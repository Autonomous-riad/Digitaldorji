import React, { useState, useEffect, useMemo } from 'react';
import { toast } from 'sonner';
import {
  Star,
  Ruler,
  Clock,
  RotateCcw,
  Plus,
  Minus,
  ShoppingBag,
  Check,
  ChevronRight,
  SlidersHorizontal,
  Sparkles,
  AlertCircle,
  Truck,
  ZoomIn,
  X,
  ArrowLeft,
} from 'lucide-react';
import {
  ReadyMadeProduct,
  ProductVariant,
  SelectedCustomization,
} from '../types/readyMade';
import { useReadyMadeCart } from '../context/ReadyMadeCartContext';
import { useTailor } from '../context/TailorContext';
import { useRouter } from '../context/RouterContext';
import { SizeChartModal } from '../components/readymade/SizeChartModal';
import { ProductCard } from '../components/readymade/ProductCard';
import { ViewportPortal } from '../components/common/ViewportPortal';
import { getReadyMadeAvailabilityStatus } from '../utils/stockAvailability';
import { formatBDT } from '../utils/currency';

const CATEGORY_BN_MAP: Record<string, string> = {
  'panjabi-kurta': 'পাঞ্জাবি / কুর্তা',
  'three-piece': 'থ্রি-পিস / সালোয়ার কামিজ',
  kurti: 'কুর্তি / সিঙ্গেল কামিজ',
  'saree-blouse': 'শাড়ির ব্লাউজ',
  'formal-shirt': 'ফরমাল শার্ট',
  'casual-shirt': 'ক্যাজুয়াল শার্ট',
  'formal-trousers': 'ফরমাল ট্রাউজার্স',
  pajama: 'পায়জামা',
  waistcoat: 'ওয়েস্টকোট / মুজিব কোট',
  saree: 'শাড়ি',
  'hijab-dupatta': 'হিজাব / ওড়না',
  'kids-wear': 'ছোটদের পোশাক',
};

function getVariantAvailableStock(variant?: ProductVariant | null): number {
  if (!variant) return 0;
  return Math.max(0, (variant.stock_quantity || 0) - (variant.reserved_quantity || 0));
}

function stripInlinePriceTag(label: string): string {
  return (label || '').replace(/\s*\(\s*\+?\s*৳[\d০-৯,]+\s*\)\s*$/u, '').trim();
}

export const ReadyMadeDetailPage: React.FC = () => {
  const { currentPath, navigate, goBack, getCatalogUrl } = useRouter();
  const { t, lang, shopSettings } = useTailor();
  const { addToCart, setIsCheckoutOpen } = useReadyMadeCart();

  // Extract slug from URL e.g. /ready-made/royal-egyptian-cotton-embroidered-panjabi
  const pathParts = currentPath.split('/');
  const slug = pathParts[2] || '';

  const [product, setProduct] = useState<ReadyMadeProduct | null>(null);
  const [related, setRelated] = useState<ReadyMadeProduct[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // User selections
  const [activeImage, setActiveImage] = useState<string>('');
  const [selectedSize, setSelectedSize] = useState<string>('');
  const [selectedColor, setSelectedColor] = useState<string>('');
  const [selectedCustoms, setSelectedCustoms] = useState<Record<string, SelectedCustomization>>({});
  const [quantity, setQuantity] = useState(1);
  const [sizeChartOpen, setSizeChartOpen] = useState(false);
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const [addNotice, setAddNotice] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<'fabric' | 'care' | 'delivery'>('fabric');

  const showTransientNotice = (msg: string) => {
    setAddNotice(msg);
    setTimeout(() => {
      setAddNotice((prev) => (prev === msg ? null : prev));
    }, 3500);
  };

  useEffect(() => {
    if (!lightboxOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setLightboxOpen(false);
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [lightboxOpen]);

  // Load product detail & related
  useEffect(() => {
    async function fetchDetail() {
      if (!slug) return;
      setLoading(true);
      setError(null);
      setQuantity(1);
      setAddNotice(null);
      try {
        const res = await fetch(`/api/ready-made/products/${slug}`);
        const data = await res.json();

        if (!res.ok || !data.success || !data.data) {
          throw new Error(data.message || 'Product not found');
        }

        const prod: ReadyMadeProduct = data.data;
        setProduct(prod);

        // Pre-select first image
        const img = prod.primary_image || prod.images?.[0]?.image_url || '/images/ready-made/panjabi-front.jpg';
        setActiveImage(img);

        // Pre-select first available size and color with real stock
        if (prod.variants && prod.variants.length > 0) {
          const firstInStock =
            prod.variants.find((v) => getVariantAvailableStock(v) > 0) || prod.variants[0];
          setSelectedSize(firstInStock.size);
          setSelectedColor(firstInStock.color);
        } else {
          setSelectedSize('');
          setSelectedColor('');
        }

        // Pre-select default options for customization groups
        const defaultCustoms: Record<string, SelectedCustomization> = {};
        if (prod.customization_groups && prod.customization_groups.length > 0) {
          prod.customization_groups.forEach((group) => {
            const defOpt =
              group.options.find((o) => o.is_default) || (group.required ? group.options[0] : undefined);
            if (defOpt) {
              defaultCustoms[group.id] = {
                group_id: group.id,
                group_name_en: group.name_en,
                group_name_bn: group.name_bn,
                option_id: defOpt.id,
                label_en: stripInlinePriceTag(defOpt.label_en),
                label_bn: stripInlinePriceTag(defOpt.label_bn),
                price_adjustment: defOpt.price_adjustment,
              };
            }
          });
        }
        setSelectedCustoms(defaultCustoms);

        // Fetch related
        const relRes = await fetch(`/api/ready-made/products/${slug}/related`);
        const relData = await relRes.json();
        if (relData.success) {
          setRelated(relData.data);
        }
      } catch (err: any) {
        setError(err.message || 'Failed to load product');
      } finally {
        setLoading(false);
      }
    }

    fetchDetail();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, [slug]);

  // Exact variant match — never silently substitute a different color
  const activeVariant = useMemo(() => {
    if (!product?.variants || product.variants.length === 0) return undefined;
    return product.variants.find(
      (v) =>
        v.size === selectedSize &&
        v.color.toLowerCase() === selectedColor.toLowerCase()
    );
  }, [product, selectedSize, selectedColor]);

  const currentStock = getVariantAvailableStock(activeVariant);

  // Clamp quantity whenever selected variant's available stock changes
  useEffect(() => {
    if (currentStock > 0 && quantity > currentStock) {
      setQuantity(currentStock);
    } else if (quantity < 1) {
      setQuantity(1);
    }
  }, [currentStock, quantity]);

  if (loading) {
    return (
      <div className="min-h-screen bg-cream-100 flex items-center justify-center p-6">
        <div className="flex flex-col items-center gap-3">
          <div className="w-10 h-10 border-4 border-purple-950 border-t-transparent rounded-full animate-spin" />
          <p className="text-sm font-semibold text-purple-950/70">
            {t('Loading Ready-Made Garment...', 'পোশাকের বিবরণ লোড হচ্ছে...')}
          </p>
        </div>
      </div>
    );
  }

  if (error || !product) {
    return (
      <div className="min-h-screen bg-cream-100 flex items-center justify-center p-6">
        <div className="bg-cream-50 p-8 rounded-2xl border border-cream-300 max-w-md w-full text-center space-y-4 shadow-sm">
          <AlertCircle className="w-12 h-12 text-rose-600 mx-auto" />
          <h2 className="text-lg font-bold text-purple-950">
            {t('Product Not Found', 'পণ্যটি খুঁজে পাওয়া যায়নি')}
          </h2>
          <p className="text-xs text-[#434C5E]">
            {error ||
              t(
                'The requested ready-made item could not be retrieved.',
                'অনুরোধকৃত রেডিমেড পণ্যটি খুঁজে পাওয়া যায়নি।'
              )}
          </p>
          <button
            onClick={() => goBack(getCatalogUrl('/ready-made'))}
            className="px-5 py-2.5 bg-purple-950 text-cream-50 rounded-xl text-xs font-bold hover:bg-purple-900 transition-colors cursor-pointer min-h-[42px]"
          >
            {t('Return to Clothes Catalog', 'পোশাক ক্যাটালগে ফিরুন')}
          </button>
        </div>
      </div>
    );
  }

  const variants = product.variants || [];
  const stockStatus = getReadyMadeAvailabilityStatus(
    currentStock,
    activeVariant?.low_stock_threshold ?? 5
  );
  const isOutOfStock = !activeVariant || stockStatus.tier === 'out_of_stock';
  const isLowStock = Boolean(activeVariant) && stockStatus.tier === 'limited_stock';

  const localizedCategory =
    lang === 'bn'
      ? CATEGORY_BN_MAP[(product.category_slug || '').toLowerCase()] || product.category
      : product.category;

  const formatPrice = (amount: number) =>
    formatBDT(amount, { useBanglaNumerals: lang === 'bn' });

  // Strict Size <-> Color handlers that never silently fall back to an unchosen variant
  const handleSelectSize = (size: string) => {
    const exactInStock = variants.find(
      (v) =>
        v.size === size &&
        v.color.toLowerCase() === selectedColor.toLowerCase() &&
        getVariantAvailableStock(v) > 0
    );
    if (exactInStock) {
      setSelectedSize(size);
      setAddNotice(null);
      return;
    }

    const alternateColorVariant = variants.find(
      (v) => v.size === size && getVariantAvailableStock(v) > 0
    );
    if (alternateColorVariant) {
      setSelectedSize(size);
      setSelectedColor(alternateColorVariant.color);
      showTransientNotice(
        t(
          `Switched color to ${alternateColorVariant.color} (available in size ${size}).`,
          `সাইজ ${size}-এর জন্য উপলভ্য রঙ "${alternateColorVariant.color}" নির্বাচন করা হয়েছে।`
        )
      );
      return;
    }

    showTransientNotice(
      t(`Size ${size} is currently out of stock.`, `সাইজ ${size} বর্তমানে স্টকে নেই।`)
    );
  };

  const handleSelectColor = (colorName: string) => {
    const exactInStock = variants.find(
      (v) =>
        v.color.toLowerCase() === colorName.toLowerCase() &&
        v.size === selectedSize &&
        getVariantAvailableStock(v) > 0
    );
    if (exactInStock) {
      setSelectedColor(colorName);
      setAddNotice(null);
      return;
    }

    const alternateSizeVariant = variants.find(
      (v) =>
        v.color.toLowerCase() === colorName.toLowerCase() &&
        getVariantAvailableStock(v) > 0
    );
    if (alternateSizeVariant) {
      setSelectedColor(colorName);
      setSelectedSize(alternateSizeVariant.size);
      showTransientNotice(
        t(
          `Switched size to ${alternateSizeVariant.size} (available in ${colorName}).`,
          `"${colorName}" রঙের জন্য উপলভ্য সাইজ ${alternateSizeVariant.size} নির্বাচন করা হয়েছে।`
        )
      );
      return;
    }

    showTransientNotice(
      t(`${colorName} is currently out of stock.`, `"${colorName}" রঙটি বর্তমানে স্টকে নেই।`)
    );
  };

  // Price calculations
  const basePrice = product.sale_price ?? product.base_price;
  const variantAdjustment = activeVariant ? activeVariant.price_adjustment : 0;
  const selectedCustomsList = Object.values(selectedCustoms);
  const customizationAdjustment = selectedCustomsList.reduce(
    (sum, c) => sum + (c.price_adjustment || 0),
    0
  );
  const liveUnitPrice = basePrice + variantAdjustment + customizationAdjustment;
  const liveTotalPrice = liveUnitPrice * quantity;

  // Live store delivery info
  const minDeliveryFee = Math.min(
    shopSettings.localPickupFee ?? shopSettings.standardPickupFee ?? 60,
    shopSettings.chattogramCityDeliveryFee ?? shopSettings.standardPickupFee ?? 80,
    shopSettings.nationwideCourierFee ?? shopSettings.standardPickupFee ?? 120
  );
  const isDeliveryFree =
    shopSettings.standardPickupFee === 0 ||
    minDeliveryFee === 0 ||
    (typeof shopSettings.freePickupMinAmount === 'number' &&
      shopSettings.freePickupMinAmount >= 0 &&
      liveTotalPrice >= shopSettings.freePickupMinAmount);

  const deliveryTimeLabel =
    lang === 'bn'
      ? 'চট্টগ্রামে ১–২ দিন | সারাদেশে ৩–৫ দিন'
      : product.delivery_time_days?.replace(/Dhaka/gi, 'Chattogram') ||
        '1–2 days in Chattogram | 3–5 days nationwide';

  const handleAddToCart = (openCheckout = false) => {
    if (!activeVariant || isOutOfStock) {
      showTransientNotice(
        t(
          'This size and color combination is out of stock.',
          'এই সাইজ এবং রঙের পণ্যটি বর্তমানে স্টকে নেই।'
        )
      );
      return;
    }

    // Buy Now skips opening CartDrawer so only CheckoutModal opens cleanly
    const res = addToCart(
      product,
      activeVariant,
      selectedCustomsList,
      quantity,
      !openCheckout
    );
    if (!res.success) {
      showTransientNotice(
        res.message ||
          t('Could not add to cart.', 'কার্টে যোগ করা যায়নি।')
      );
      return;
    }

    if (openCheckout) {
      setIsCheckoutOpen(true);
    } else {
      toast.success(
        t(
          `Added ${product.name_en} (${activeVariant.size}) to cart`,
          `${product.name_bn || product.name_en} (${activeVariant.size}) কার্টে যোগ হয়েছে`
        )
      );
    }
  };

  return (
    <div className="min-h-screen bg-cream-100/70 pb-40 md:pb-20">
      {/* Breadcrumbs */}
      <div className="bg-cream-50 border-b border-cream-300">
        <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 py-2.5 sm:py-3 text-xs text-[#434C5E] flex items-center gap-1.5 overflow-x-auto no-scrollbar">
          <button
            type="button"
            onClick={() => goBack(getCatalogUrl('/ready-made'))}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 mr-1 rounded-lg bg-cream-200 hover:bg-cream-300 text-purple-950 font-semibold transition-colors shrink-0 cursor-pointer min-h-[32px]"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>{t('Back', 'পেছনে')}</span>
          </button>
          <button
            onClick={() => navigate('/')}
            className="hidden sm:inline hover:text-purple-950 transition-colors cursor-pointer shrink-0"
          >
            {t('Home', 'হোম')}
          </button>
          <ChevronRight className="hidden sm:inline w-3 h-3 text-purple-950/40 shrink-0" />
          <button
            onClick={() => navigate(getCatalogUrl('/ready-made'))}
            className="hover:text-purple-950 transition-colors cursor-pointer shrink-0 font-medium"
          >
            {t('Clothes', 'পোশাক')}
          </button>
          <ChevronRight className="w-3 h-3 text-purple-950/40 shrink-0" />
          <span className="text-purple-950/80 font-medium shrink-0">{localizedCategory}</span>
          <ChevronRight className="hidden sm:inline w-3 h-3 text-purple-950/40 shrink-0" />
          <span className="hidden sm:inline text-purple-950 font-bold truncate max-w-[220px]">
            {lang === 'bn' ? product.name_bn : product.name_en}
          </span>
        </div>
      </div>

      {/* Main Product Container */}
      <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 pt-4 sm:pt-8">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 sm:gap-8 items-start">
          {/* Left Gallery: Sticky Column (lg:col-span-6) */}
          <div className="lg:col-span-6 space-y-3 sm:space-y-4 lg:sticky lg:top-20">
            {/* Primary Main Image Frame */}
            <div
              onClick={() => setLightboxOpen(true)}
              className="relative aspect-[4/3] sm:aspect-3/4 rounded-2xl overflow-hidden bg-cream-50 border border-cream-300 shadow-sm group cursor-zoom-in"
            >
              <img
                src={activeImage}
                alt={lang === 'bn' ? product.name_bn || product.name_en : product.name_en}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover object-center group-hover:scale-102 transition-transform duration-500"
                onError={(e) => {
                  (e.target as HTMLImageElement).src = '/images/ready-made/panjabi-front.jpg';
                }}
              />

              {/* Status Badge */}
              <div className="absolute top-3 left-3 sm:top-4 sm:left-4 flex flex-col gap-1.5">
                {product.sale_price && product.sale_price < product.base_price && (
                  <span className="px-2.5 py-1 bg-rose-600 text-white text-xs font-extrabold rounded-lg shadow-sm tabular-nums">
                    {Math.round(
                      ((product.base_price - product.sale_price) / product.base_price) * 100
                    )}
                    % {t('OFF', 'ছাড়')}
                  </span>
                )}
                {product.ready_to_ship && (
                  <span className="px-2.5 py-1 bg-purple-950/90 text-cream-50 text-xs font-semibold rounded-lg backdrop-blur-xs flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5 text-amber-300" />
                    <span>{t('Ready to Ship', 'রেডি টু শিপ')}</span>
                  </span>
                )}
              </div>

              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setLightboxOpen(true);
                }}
                aria-label={t('Zoom product image', 'বড় করে দেখুন')}
                className="absolute bottom-3 right-3 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-cream-50/95 hover:bg-cream-50 text-purple-950 border border-cream-300 shadow-sm text-xs font-semibold cursor-pointer transition-colors"
              >
                <ZoomIn className="w-3.5 h-3.5" />
                <span>{t('Preview', 'বড় করে দেখুন')}</span>
              </button>
            </div>

            {/* Viewport-Centered Gallery Lightbox */}
            {lightboxOpen && (
              <ViewportPortal>
                <div
                  className="fixed inset-0 z-[70] bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-3 sm:p-6 overscroll-contain animate-fadeIn"
                  onClick={() => setLightboxOpen(false)}
                  role="dialog"
                  aria-modal="true"
                >
                  <div
                    className="bg-cream-50 rounded-2xl max-w-3xl w-full max-h-[92dvh] flex flex-col overflow-hidden border border-cream-300 shadow-2xl animate-modalPop"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <div className="px-5 py-3.5 border-b border-cream-300 flex items-center justify-between gap-3 bg-cream-100 shrink-0">
                      <div className="min-w-0">
                        <h3 className="text-sm sm:text-base font-bold text-purple-950 truncate">
                          {lang === 'bn' ? product.name_bn : product.name_en}
                        </h3>
                        <p className="text-xs text-[#434C5E] font-mono tabular-nums">
                          {formatPrice(liveUnitPrice)}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setLightboxOpen(false)}
                        aria-label={t('Close preview', 'প্রিভিউ বন্ধ করুন')}
                        className="p-2 rounded-lg text-[#434C5E] hover:text-purple-950 hover:bg-cream-200 transition-colors cursor-pointer"
                      >
                        <X className="w-5 h-5" />
                      </button>
                    </div>

                    <div className="flex-1 min-h-0 p-4 sm:p-6 bg-cream-100/70 flex items-center justify-center overflow-hidden">
                      <img
                        src={activeImage}
                        alt={lang === 'bn' ? product.name_bn || product.name_en : product.name_en}
                        referrerPolicy="no-referrer"
                        className="max-h-[65dvh] w-auto max-w-full object-contain rounded-xl border border-cream-300 bg-white shadow-xs"
                        onError={(e) => {
                          (e.target as HTMLImageElement).src = '/images/ready-made/panjabi-front.jpg';
                        }}
                      />
                    </div>

                    {product.images && product.images.length > 1 && (
                      <div className="px-5 py-3 border-t border-cream-300 bg-cream-50 flex items-center gap-2 overflow-x-auto shrink-0">
                        {product.images.map((img) => (
                          <button
                            key={img.id}
                            type="button"
                            onClick={() => setActiveImage(img.image_url)}
                            className={`w-14 h-16 rounded-lg overflow-hidden border-2 shrink-0 cursor-pointer transition-all ${
                              activeImage === img.image_url
                                ? 'border-purple-950 ring-2 ring-purple-950/20'
                                : 'border-cream-300 opacity-70 hover:opacity-100'
                            }`}
                          >
                            <img
                              src={img.image_url}
                              alt={img.alt_en || product.name_en}
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-cover"
                            />
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </ViewportPortal>
            )}

            {/* Thumbnail Carousel */}
            {product.images && product.images.length > 1 && (
              <div className="flex items-center gap-2 overflow-x-auto pb-1">
                {product.images.map((img) => (
                  <button
                    key={img.id}
                    type="button"
                    onClick={() => setActiveImage(img.image_url)}
                    className={`relative w-16 h-16 sm:w-20 sm:h-24 rounded-xl overflow-hidden border-2 transition-all shrink-0 bg-cream-50 cursor-pointer ${
                      activeImage === img.image_url
                        ? 'border-purple-950 shadow-md ring-2 ring-purple-950/20'
                        : 'border-cream-300 opacity-70 hover:opacity-100'
                    }`}
                  >
                    <img
                      src={img.image_url}
                      alt={img.alt_en || product.name_en}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                      onError={(e) => {
                        (e.target as HTMLImageElement).src = '/images/ready-made/panjabi-front.jpg';
                      }}
                    />
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Right Product Configurator Column (lg:col-span-6) */}
          <div className="lg:col-span-6 space-y-4 sm:space-y-6">
            {/* Title & Metadata */}
            <div className="bg-cream-50 p-4 sm:p-6 rounded-2xl border border-cream-300 shadow-2xs space-y-3">
              <div className="flex items-center justify-between gap-2 text-xs text-[#434C5E]">
                <span className="font-bold text-purple-950 tracking-wide">
                  {localizedCategory}
                </span>

                <div className="flex items-center gap-1.5 text-purple-950 tabular-nums">
                  <div className="flex items-center text-amber-500">
                    <Star className="w-4 h-4 fill-amber-500" />
                    <span className="font-bold ml-1 text-purple-950">
                      {product.rating.toFixed(1)}
                    </span>
                  </div>
                  <span className="text-purple-950/40">·</span>
                  <span className="text-purple-950/70 font-medium">
                    {product.review_count} {t('verified reviews', 'টি রিভিউ')}
                  </span>
                </div>
              </div>

              <h1 className="text-xl sm:text-3xl font-extrabold text-purple-950 font-serif-title leading-tight">
                {lang === 'bn' ? product.name_bn : product.name_en}
              </h1>

              <p className="text-xs sm:text-sm text-purple-950/75 leading-relaxed">
                {lang === 'bn' ? product.description_bn : product.description_en}
              </p>

              {/* Price Display */}
              <div className="pt-2 border-t border-cream-200 flex items-baseline gap-3 tabular-nums">
                <div className="text-2xl sm:text-3xl font-extrabold text-purple-950 font-mono">
                  {formatPrice(liveUnitPrice)}
                </div>
                {product.sale_price && product.sale_price < product.base_price && (
                  <div className="text-sm text-purple-950/40 line-through font-mono">
                    {formatPrice(product.base_price)}
                  </div>
                )}
              </div>

              {/* Stock status announcement */}
              <div className="flex items-center gap-2 text-xs pt-1">
                {isOutOfStock ? (
                  <div className="flex items-center gap-1.5 text-rose-700 font-bold">
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    <span>
                      {t(
                        'Currently Out of Stock in this size & color',
                        'এই সাইজ ও রঙে বর্তমানে স্টক শেষ'
                      )}
                    </span>
                  </div>
                ) : isLowStock ? (
                  <div className="flex items-center gap-1.5 text-amber-800 font-bold">
                    <AlertCircle className="w-4 h-4 text-amber-600 shrink-0" />
                    <span>
                      {t('Limited Stock — Order Soon', 'সীমিত স্টক — দ্রুত অর্ডার করুন')}
                    </span>
                  </div>
                ) : (
                  <div className="flex items-center gap-1.5 text-emerald-700 font-medium">
                    <Check className="w-4 h-4 text-emerald-600 shrink-0" />
                    <span>
                      {t(
                        'In Stock & Ready for Dispatch',
                        'স্টকে রয়েছে এবং ডেলিভারির জন্য প্রস্তুত'
                      )}
                    </span>
                  </div>
                )}
              </div>
            </div>

            {/* Selectors: Size, Color & Customizations */}
            <div className="bg-cream-50 p-4 sm:p-6 rounded-2xl border border-cream-300 shadow-2xs space-y-5">
              {/* Variant Auto-Switch / Stock Notice */}
              {addNotice && (
                <div className="p-3 bg-amber-50 border border-amber-200 text-xs text-amber-900 rounded-xl flex items-center gap-2 animate-fadeIn">
                  <AlertCircle className="w-4 h-4 text-amber-600 shrink-0" />
                  <span>{addNotice}</span>
                </div>
              )}

              {/* Size Selector */}
              <div>
                <div className="flex items-center justify-between mb-2">
                  <span className="text-xs font-bold text-purple-950 tracking-wide">
                    {t('Select Size', 'সাইজ নির্বাচন করুন')}:{' '}
                    <strong className="text-purple-950">{selectedSize}</strong>
                  </span>
                  <button
                    type="button"
                    onClick={() => setSizeChartOpen(true)}
                    className="text-xs text-purple-900 hover:text-purple-950 font-bold flex items-center gap-1 hover:underline cursor-pointer"
                  >
                    <Ruler className="w-3.5 h-3.5" />
                    <span>{t('Size Chart', 'সাইজ চার্ট')}</span>
                  </button>
                </div>

                <div className="flex flex-wrap gap-2">
                  {product.available_sizes?.map((size) => {
                    const isSelected = selectedSize === size;
                    const inStockAnyColor = variants.some(
                      (v) => v.size === size && getVariantAvailableStock(v) > 0
                    );
                    const inStockSelectedColor = variants.some(
                      (v) =>
                        v.size === size &&
                        v.color.toLowerCase() === selectedColor.toLowerCase() &&
                        getVariantAvailableStock(v) > 0
                    );
                    return (
                      <button
                        key={size}
                        type="button"
                        disabled={!inStockAnyColor}
                        onClick={() => handleSelectSize(size)}
                        title={
                          !inStockAnyColor
                            ? t('Out of stock', 'স্টক শেষ')
                            : !inStockSelectedColor
                            ? t('Available in another color', 'অন্য রঙে পাওয়া যাবে')
                            : size
                        }
                        className={`min-w-[48px] py-2 px-3.5 rounded-xl text-xs font-bold border transition-all min-h-[42px] ${
                          isSelected
                            ? 'bg-purple-950 text-cream-50 border-purple-950 shadow-sm cursor-pointer'
                            : !inStockAnyColor
                            ? 'bg-cream-200/50 text-purple-950/30 border-cream-200 cursor-not-allowed line-through'
                            : inStockSelectedColor
                            ? 'bg-cream-100 text-purple-950 border-cream-300 hover:border-purple-800 hover:bg-cream-200 cursor-pointer'
                            : 'bg-cream-100/60 text-purple-950/65 border-dashed border-cream-400 hover:border-purple-800 hover:bg-cream-200 cursor-pointer'
                        }`}
                      >
                        {size}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Color Swatches */}
              {product.available_colors && product.available_colors.length > 0 && (
                <div>
                  <span className="text-xs font-bold text-purple-950 tracking-wide block mb-2">
                    {t('Select Color', 'রং নির্বাচন করুন')}:{' '}
                    <strong className="text-purple-950">{selectedColor}</strong>
                  </span>

                  <div className="flex flex-wrap items-center gap-2.5">
                    {product.available_colors.map((color) => {
                      const isSelected =
                        selectedColor.toLowerCase() === color.name.toLowerCase();
                      const inStockAnySize = variants.some(
                        (v) =>
                          v.color.toLowerCase() === color.name.toLowerCase() &&
                          getVariantAvailableStock(v) > 0
                      );
                      const inStockCurrentSize = variants.some(
                        (v) =>
                          v.color.toLowerCase() === color.name.toLowerCase() &&
                          v.size === selectedSize &&
                          getVariantAvailableStock(v) > 0
                      );

                      return (
                        <button
                          key={color.name}
                          type="button"
                          disabled={!inStockAnySize}
                          onClick={() => handleSelectColor(color.name)}
                          title={
                            !inStockAnySize
                              ? `${color.name} (${t('Out of stock', 'স্টক শেষ')})`
                              : !inStockCurrentSize
                              ? `${color.name} (${t('Available in other size', 'অন্য সাইজে উপলভ্য')})`
                              : color.name
                          }
                          className={`inline-flex items-center gap-2 px-2.5 py-1.5 rounded-xl border text-xs font-semibold transition-all min-h-[38px] ${
                            isSelected
                              ? 'border-purple-950 bg-cream-200 text-purple-950 ring-1 ring-purple-950 cursor-pointer'
                              : !inStockAnySize
                              ? 'border-cream-200 bg-cream-100/50 text-purple-950/35 opacity-50 cursor-not-allowed line-through'
                              : inStockCurrentSize
                              ? 'border-cream-300 bg-cream-100 text-purple-950 hover:border-purple-800 cursor-pointer'
                              : 'border-dashed border-cream-400 bg-cream-100/60 text-purple-950/70 hover:border-purple-800 cursor-pointer'
                          }`}
                        >
                          <span
                            className="block w-4 h-4 rounded-full border border-black/15 shadow-xs shrink-0"
                            style={{ backgroundColor: color.hex }}
                          />
                          <span>{color.name}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Ready-Made Product Customization Add-ons */}
              {product.customization_groups && product.customization_groups.length > 0 && (
                <div className="pt-3 border-t border-cream-300 space-y-4">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-purple-950 tracking-wide">
                    <SlidersHorizontal className="w-3.5 h-3.5 text-purple-800" />
                    <span>{t('Atelier Finishing & Add-ons', 'অতিরিক্ত কাস্টমাইজেশন')}</span>
                  </div>

                  {product.customization_groups.map((group) => {
                    const activeOptId = selectedCustoms[group.id]?.option_id;
                    return (
                      <div key={group.id} className="space-y-1.5">
                        <span className="text-xs font-semibold text-purple-950 block">
                          {lang === 'bn' ? group.name_bn : group.name_en}
                        </span>
                        <div className="flex flex-wrap gap-2">
                          {group.options.map((opt) => {
                            const isSelected = activeOptId === opt.id;
                            const cleanLabelEn = stripInlinePriceTag(opt.label_en);
                            const cleanLabelBn = stripInlinePriceTag(opt.label_bn);
                            return (
                              <button
                                key={opt.id}
                                type="button"
                                onClick={() => {
                                  setSelectedCustoms((prev) => {
                                    if (isSelected && !group.required) {
                                      const copy = { ...prev };
                                      delete copy[group.id];
                                      return copy;
                                    }
                                    return {
                                      ...prev,
                                      [group.id]: {
                                        group_id: group.id,
                                        group_name_en: group.name_en,
                                        group_name_bn: group.name_bn,
                                        option_id: opt.id,
                                        label_en: cleanLabelEn,
                                        label_bn: cleanLabelBn,
                                        price_adjustment: opt.price_adjustment,
                                      },
                                    };
                                  });
                                }}
                                className={`px-3 py-2 rounded-xl text-xs font-semibold border transition-all cursor-pointer flex items-center gap-1.5 min-h-[38px] ${
                                  isSelected
                                    ? 'bg-purple-950 text-cream-50 border-purple-950 shadow-2xs'
                                    : 'bg-cream-100 text-purple-950 border-cream-300 hover:bg-cream-200'
                                }`}
                              >
                                <span>{lang === 'bn' ? cleanLabelBn : cleanLabelEn}</span>
                                {opt.price_adjustment > 0 && (
                                  <span
                                    className={`font-mono text-[11px] font-bold tabular-nums ${
                                      isSelected ? 'text-amber-300' : 'text-purple-800'
                                    }`}
                                  >
                                    +{formatPrice(opt.price_adjustment)}
                                  </span>
                                )}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Quantity and Actions Bar */}
            <div className="bg-cream-50 p-4 sm:p-6 rounded-2xl border border-cream-300 shadow-sm space-y-4">
              <div className="flex items-center gap-4">
                {/* Quantity Stepper */}
                <div className="flex items-center border border-cream-300 rounded-xl overflow-hidden bg-cream-100 shrink-0">
                  <button
                    type="button"
                    onClick={() => setQuantity(Math.max(1, quantity - 1))}
                    disabled={quantity <= 1 || isOutOfStock}
                    aria-label={t('Decrease quantity', 'পরিমাণ কমান')}
                    className="p-2.5 text-purple-950 hover:bg-cream-200 disabled:opacity-40 transition-colors cursor-pointer min-h-[40px] min-w-[40px] flex items-center justify-center"
                  >
                    <Minus className="w-4 h-4" />
                  </button>
                  <span className="px-4 text-xs font-bold text-purple-950 min-w-[32px] text-center tabular-nums">
                    {quantity}
                  </span>
                  <button
                    type="button"
                    onClick={() => setQuantity(Math.min(currentStock || 1, quantity + 1))}
                    disabled={isOutOfStock || quantity >= currentStock}
                    aria-label={t('Increase quantity', 'পরিমাণ বাড়ান')}
                    className="p-2.5 text-purple-950 hover:bg-cream-200 disabled:opacity-40 transition-colors cursor-pointer min-h-[40px] min-w-[40px] flex items-center justify-center"
                  >
                    <Plus className="w-4 h-4" />
                  </button>
                </div>

                {/* Live total display */}
                <div className="text-right flex-1 tabular-nums">
                  <span className="text-[11px] text-purple-950/70 block">
                    {t('Total for', 'মোট')} {quantity} {t('piece(s)', 'টি')}
                  </span>
                  <span className="text-xl sm:text-2xl font-extrabold text-purple-950 font-mono">
                    {formatPrice(liveTotalPrice)}
                  </span>
                </div>
              </div>

              {/* Action Buttons (always visible inline; mirrored in sticky mobile bar) */}
              <div className="grid grid-cols-2 gap-2 sm:gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => handleAddToCart(false)}
                  disabled={isOutOfStock}
                  className="py-3.5 px-2.5 sm:px-4 bg-cream-200 hover:bg-cream-300 border border-cream-300 disabled:opacity-40 text-purple-950 rounded-xl text-xs sm:text-sm font-bold shadow-2xs hover:shadow-xs transition-all flex items-center justify-center gap-1.5 sm:gap-2 cursor-pointer min-h-[44px] min-w-0 whitespace-nowrap"
                >
                  <ShoppingBag className="w-4 h-4 shrink-0" />
                  <span className="truncate">{t('Add to Cart', 'কার্টে যোগ করুন')}</span>
                </button>

                <button
                  type="button"
                  onClick={() => handleAddToCart(true)}
                  disabled={isOutOfStock}
                  className="py-3.5 px-2.5 sm:px-4 bg-purple-950 hover:bg-purple-900 disabled:opacity-40 text-cream-50 rounded-xl text-xs sm:text-sm font-bold shadow-md hover:shadow-lg transition-all flex items-center justify-center gap-1.5 sm:gap-2 cursor-pointer min-h-[44px] min-w-0 whitespace-nowrap"
                >
                  <Sparkles className="w-4 h-4 shrink-0" />
                  <span className="truncate">{t('Buy Now', 'এখনই অর্ডার')}</span>
                </button>
              </div>

              {/* Assurances (Live store delivery charge & return policy) */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-3 border-t border-cream-200 text-[11px] text-purple-950/75">
                <div className="flex items-center gap-1.5">
                  <Truck className="w-3.5 h-3.5 text-purple-800 shrink-0" />
                  <span>
                    {isDeliveryFree
                      ? t('FREE standard delivery included', 'ফ্রি স্ট্যান্ডার্ড ডেলিভারি প্রযোজ্য')
                      : t(
                          `Standard delivery from ${formatPrice(minDeliveryFee)}`,
                          `ডেলিভারি চার্জ ${formatPrice(minDeliveryFee)} থেকে`
                        )}
                  </span>
                </div>
                <div className="flex items-center gap-1.5">
                  <RotateCcw className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                  <span>{lang === 'bn' ? product.return_policy_bn : product.return_policy_en}</span>
                </div>
              </div>
            </div>

            {/* Product Details Tabs (Fabric, Care, Delivery) */}
            <div className="bg-cream-50 rounded-2xl border border-cream-300 overflow-hidden shadow-2xs">
              <div className="flex overflow-x-auto no-scrollbar border-b border-cream-300 bg-cream-100/70 text-xs font-bold">
                <button
                  type="button"
                  onClick={() => setActiveTab('fabric')}
                  className={`flex-1 shrink-0 py-3 px-3 sm:px-4 text-center transition-colors cursor-pointer min-h-[42px] whitespace-nowrap ${
                    activeTab === 'fabric'
                      ? 'bg-cream-50 text-purple-950 border-b-2 border-purple-950'
                      : 'text-purple-950/70 hover:text-purple-950'
                  }`}
                >
                  {t('Fabric Specs', 'কাপড়ের বিবরণ')}
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('care')}
                  className={`flex-1 shrink-0 py-3 px-3 sm:px-4 text-center transition-colors cursor-pointer min-h-[42px] whitespace-nowrap ${
                    activeTab === 'care'
                      ? 'bg-cream-50 text-purple-950 border-b-2 border-purple-950'
                      : 'text-purple-950/70 hover:text-purple-950'
                  }`}
                >
                  {t('Wash & Care', 'যত্ন নির্দেশিকা')}
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('delivery')}
                  className={`flex-1 shrink-0 py-3 px-3 sm:px-4 text-center transition-colors cursor-pointer min-h-[42px] whitespace-nowrap ${
                    activeTab === 'delivery'
                      ? 'bg-cream-50 text-purple-950 border-b-2 border-purple-950'
                      : 'text-purple-950/70 hover:text-purple-950'
                  }`}
                >
                  {t('Shipping & Returns', 'শিপিং ও রিটার্ন')}
                </button>
              </div>

              <div className="p-4 sm:p-5 text-xs text-purple-950/80 leading-relaxed">
                {activeTab === 'fabric' && <p>{product.fabric_description}</p>}
                {activeTab === 'care' && <p>{product.care_instructions}</p>}
                {activeTab === 'delivery' && (
                  <div className="space-y-2">
                    <p>
                      <strong>{t('Dispatch Time:', 'ডেলিভারি সময়:')}</strong> {deliveryTimeLabel}
                    </p>
                    <p>
                      <strong>{t('Return Policy:', 'রিটার্ন পলিসি:')}</strong>{' '}
                      {lang === 'bn' ? product.return_policy_bn : product.return_policy_en}
                    </p>
                    <p>
                      {t(
                        'Our doorstep exchange guarantees a risk-free experience. If the size does not fit comfortably, our courier will swap it for the right size.',
                        'আমাদের হোম ডেলিভারিতে সাইজ পরিবর্তন সম্পূর্ণ ঝুঁকিমুক্ত। সাইজ না মিললে সহজে এক্সচেঞ্জ করা যাবে।'
                      )}
                    </p>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Related Products Carousel */}
        {related.length > 0 && (
          <div className="mt-12 sm:mt-16 space-y-5 pt-8 sm:pt-10 border-t border-cream-300">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="text-lg sm:text-2xl font-bold text-purple-950 font-serif-title">
                  {t('You May Also Like', 'সম্পর্কিত আরও কালেকশন')}
                </h3>
                <p className="text-xs text-[#434C5E]">
                  {t(
                    'Hand-picked complementary garments from the atelier',
                    'একই ক্যাটাগরির আরও আকর্ষণীয় রেডিমেড পোশাক'
                  )}
                </p>
              </div>
              <button
                type="button"
                onClick={() => navigate('/ready-made')}
                className="text-xs font-bold text-purple-950 hover:underline shrink-0 cursor-pointer"
              >
                {t('View All', 'সবগুলো দেখুন')} →
              </button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-5">
              {related.map((rel) => (
                <ProductCard key={rel.id} product={rel} />
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Slim Fixed Mobile Bottom Order Bar (sits cleanly above MobileBottomNav) */}
      <ViewportPortal lockScroll={false}>
        <div className="md:hidden fixed bottom-[56px] left-0 right-0 z-40 bg-cream-50/95 backdrop-blur-md border-t border-cream-300 px-3 py-2 shadow-[0_-4px_12px_rgba(30,37,48,0.08)]">
          <div className="flex items-center justify-between gap-2 max-w-lg mx-auto">
            <div className="min-w-0 shrink-0 tabular-nums">
              <span className="text-[10px] text-[#434C5E] block leading-none truncate max-w-[110px]">
                {selectedSize ? `${selectedSize} · ×${quantity}` : t('Total', 'মোট')}
              </span>
              <span className="text-base font-extrabold text-purple-950 font-mono leading-tight whitespace-nowrap">
                {formatPrice(liveTotalPrice)}
              </span>
            </div>

            <div className="flex items-center gap-1.5 flex-1 justify-end min-w-0">
              <button
                type="button"
                onClick={() => handleAddToCart(false)}
                disabled={isOutOfStock}
                aria-label={t('Add to Cart', 'কার্টে যোগ করুন')}
                className="w-11 h-11 px-0 min-[410px]:w-auto min-[410px]:px-3 py-2 bg-cream-200 hover:bg-cream-300 border border-cream-300 disabled:opacity-40 text-purple-950 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer shrink-0 whitespace-nowrap"
              >
                <ShoppingBag className="w-4 h-4 shrink-0" />
                <span className="hidden min-[410px]:inline">{t('Cart', 'কার্ট')}</span>
              </button>

              <button
                type="button"
                onClick={() => handleAddToCart(true)}
                disabled={isOutOfStock}
                className="flex-1 min-w-0 max-w-[195px] h-11 px-3 py-2 bg-purple-950 hover:bg-purple-900 disabled:opacity-40 text-cream-50 rounded-xl text-xs font-bold shadow-sm flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <Sparkles className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">{isOutOfStock ? t('Sold Out', 'স্টক শেষ') : t('Buy Now', 'এখনই অর্ডার')}</span>
              </button>
            </div>
          </div>
        </div>
      </ViewportPortal>

      {/* Size Chart Modal */}
      <SizeChartModal
        isOpen={sizeChartOpen}
        onClose={() => setSizeChartOpen(false)}
        productName={lang === 'bn' ? product.name_bn : product.name_en}
        category={localizedCategory}
        sizeChart={product.size_chart}
      />
    </div>
  );
};
