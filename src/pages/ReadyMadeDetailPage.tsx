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
  Sparkles,
  AlertCircle,
  Truck,
  ZoomIn,
  X,
  ArrowLeft,
  Heart,
} from 'lucide-react';
import {
  ReadyMadeProduct,
  ProductVariant,
} from '../types/readyMade';
import { useReadyMadeCart } from '../context/ReadyMadeCartContext';
import { useWishlist } from '../context/WishlistContext';
import { useTailor } from '../context/TailorContext';
import { useRouter } from '../context/RouterContext';
import { SizeChartModal } from '../components/readymade/SizeChartModal';
import { ProductCard } from '../components/readymade/ProductCard';
import { ViewportPortal } from '../components/common/ViewportPortal';
import { SEOHead } from '../components/common/SEOHead';
import { tr } from '../i18n/translations';
import { getReadyMadeAvailabilityStatus } from '../utils/stockAvailability';
import { formatBDT } from '../utils/currency';
import {
  buildDeliveryPolicyText,
  calculateDeliveryCharge,
  formatDeliveryTimelineLine,
  resolveEffectiveDeliveryConfig,
} from '../config/deliveryFees';
import { getStoredToken, fetchWithTimeout } from '../services/api';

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
  wallets: 'ওয়ালেট / মানিব্যাগ',
  bags: 'ব্যাগ',
  belts: 'বেল্ট',
  'gift-accessories': 'গিফট ও অন্যান্য',
};

function getVariantAvailableStock(variant?: ProductVariant | null): number {
  if (!variant) return 0;
  return Math.max(0, (variant.stock_quantity || 0) - (variant.reserved_quantity || 0));
}

const WishlistDetailButton: React.FC<{ product: ReadyMadeProduct }> = ({ product }) => {
  const { isWishlisted, toggleWishlist } = useWishlist();
  const { t } = useTailor();
  const saved = isWishlisted(product.id);
  return (
    <button
      type="button"
      onClick={() => {
        const added = toggleWishlist(product);
        toast.success(
          added
            ? t('Saved to wishlist', 'উইশলিস্টে সংরক্ষিত হয়েছে')
            : t('Removed from wishlist', 'উইশলিস্ট থেকে সরানো হয়েছে')
        );
      }}
      aria-label={saved ? t('Remove from wishlist', 'উইশলিস্ট থেকে সরান') : t('Save to wishlist', 'উইশলিস্টে রাখুন')}
      title={saved ? t('Saved in wishlist', 'উইশলিস্টে আছে') : t('Save to wishlist', 'উইশলিস্টে রাখুন')}
      className={`shrink-0 w-10 h-10 rounded-xl border flex items-center justify-center transition-colors cursor-pointer ${
        saved
          ? 'bg-rose-50 border-rose-300 text-rose-600'
          : 'bg-cream-100 hover:bg-cream-200 border-cream-300 text-purple-950/75 hover:text-rose-600'
      }`}
    >
      <Heart className={`w-5 h-5 ${saved ? 'fill-rose-600' : ''}`} />
    </button>
  );
};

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
  const [showReferencePhoto, setShowReferencePhoto] = useState<boolean>(false);
  const [selectedSize, setSelectedSize] = useState<string>('');
  const [selectedColor, setSelectedColor] = useState<string>('');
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

  // Load product detail & related
  useEffect(() => {
    async function fetchDetail() {
      if (!slug) return;
      setLoading(true);
      setError(null);
      setQuantity(1);
      setAddNotice(null);
      try {
        const token = getStoredToken();
        const authHeaders: HeadersInit | undefined = token
          ? { Authorization: `Bearer ${token}` }
          : undefined;
        const res = await fetchWithTimeout(`/api/ready-made/products/${slug}`, {
          headers: authHeaders,
          timeoutMs: 15000,
        });
        const data = await res.json();

        if (!res.ok || !data.success || !data.data) {
          throw new Error(data.message || 'Product not found');
        }

        const prod: ReadyMadeProduct = data.data;
        setProduct(prod);

        // Pre-select first available size and color (preferring a variant with a matching photo by image_url/image_id OR product_images color tag)
        let initialVariant: ProductVariant | undefined;
        if (prod.variants && prod.variants.length > 0) {
          const imageColors = new Set(
            (prod.images || [])
              .map((img) => (img.color || '').trim().toLowerCase())
              .filter(Boolean)
          );
          const hasMatchingPhoto = (v: ProductVariant) =>
            Boolean(v.image_url || v.image_id) ||
            (Boolean(v.color) && imageColors.has(v.color.trim().toLowerCase()));

          initialVariant =
            prod.variants.find((v) => getVariantAvailableStock(v) > 0 && hasMatchingPhoto(v)) ||
            prod.variants.find((v) => getVariantAvailableStock(v) > 0) ||
            prod.variants.find((v) => hasMatchingPhoto(v)) ||
            prod.variants[0];
          setSelectedSize(initialVariant.size);
          setSelectedColor(initialVariant.color);
        } else {
          setSelectedSize('');
          setSelectedColor('');
        }

        // Pre-select matching variant image or primary image
        const fallbackImg =
          prod.department === 'accessories' || currentPath.startsWith('/accessories')
            ? '/images/accessories/wallet.jpg'
            : '/images/ready-made/panjabi-front.jpg';
        const initialVariantImg =
          initialVariant?.image_url ||
          (initialVariant?.image_id
            ? prod.images?.find((i) => i.id === initialVariant?.image_id)?.image_url
            : undefined);
        const img =
          initialVariantImg || prod.primary_image || prod.images?.[0]?.image_url || fallbackImg;
        setActiveImage(img);
        setShowReferencePhoto(false);

        // Fetch related
        const relRes = await fetchWithTimeout(`/api/ready-made/products/${slug}/related`, {
          headers: authHeaders,
          timeoutMs: 12000,
        });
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

  // Unified gallery list combining product images and any unique variant image URLs
  const galleryImages = useMemo(() => {
    if (!product) return [];
    const base = [...(product.images || [])].sort((a, b) => a.sort_order - b.sort_order);
    const seen = new Set(base.map((img) => img.image_url));
    (product.variants || []).forEach((v, idx) => {
      if (v.image_url && !seen.has(v.image_url)) {
        seen.add(v.image_url);
        base.push({
          id: v.image_id || `var-img-${v.id}-${idx}`,
          product_id: product.id,
          variant_id: v.id,
          color: v.color,
          image_url: v.image_url,
          alt_en: `${product.name_en} - ${v.color}`,
          alt_bn: `${product.name_bn || product.name_en} - ${v.color}`,
          sort_order: base.length + 1,
          is_primary: false,
        });
      }
    });
    return base;
  }, [product]);

  // Resolve the dedicated image URL for the currently selected variant / color (if one exists)
  const selectedVariantImageUrl = useMemo(() => {
    if (!product) return undefined;
    if (activeVariant?.image_url) return activeVariant.image_url;
    if (activeVariant?.image_id) {
      const byId = galleryImages.find((img) => img.id === activeVariant.image_id);
      if (byId) return byId.image_url;
    }
    if (selectedColor) {
      const colorLower = selectedColor.toLowerCase();
      const sameColorVariant = (product.variants || []).find(
        (v) => v.color.toLowerCase() === colorLower && (v.image_url || v.image_id)
      );
      if (sameColorVariant?.image_url) return sameColorVariant.image_url;
      if (sameColorVariant?.image_id) {
        const byId = galleryImages.find((img) => img.id === sameColorVariant.image_id);
        if (byId) return byId.image_url;
      }
      const byColorTag = galleryImages.find(
        (img) => img.color && img.color.toLowerCase() === colorLower
      );
      if (byColorTag) return byColorTag.image_url;
    }
    return undefined;
  }, [product, activeVariant, selectedColor, galleryImages]);

  // Detect whether this product tracks per-color images
  const hasVariantColorMapping = useMemo(() => {
    if (!product) return false;
    return Boolean(
      (product.variants || []).some((v) => Boolean(v.image_url || v.image_id)) ||
        galleryImages.some((img) => Boolean(img.color))
    );
  }, [product, galleryImages]);

  const isSelectedColorMissingPhoto = Boolean(
    selectedColor && hasVariantColorMapping && !selectedVariantImageUrl
  );

  // Sync displayed photo whenever variant color/size changes
  useEffect(() => {
    setShowReferencePhoto(false);
    if (selectedVariantImageUrl) {
      setActiveImage(selectedVariantImageUrl);
    } else if (product) {
      const primaryUrl = product.primary_image || galleryImages[0]?.image_url;
      if (primaryUrl) setActiveImage(primaryUrl);
    }
  }, [selectedColor, selectedSize, selectedVariantImageUrl, product, galleryImages]);

  const currentStock = getVariantAvailableStock(activeVariant);

  // Clamp quantity whenever selected variant's available stock changes
  useEffect(() => {
    if (currentStock > 0 && quantity > currentStock) {
      setQuantity(currentStock);
    } else if (quantity < 1) {
      setQuantity(1);
    }
  }, [currentStock, quantity]);

  const isAccessoryRoute = currentPath.startsWith('/accessories') || product?.department === 'accessories';
  const catalogBasePath = isAccessoryRoute ? '/accessories' : '/ready-made';
  const fallbackImage = isAccessoryRoute ? '/images/accessories/wallet.jpg' : '/images/ready-made/panjabi-front.jpg';

  if (loading) {
    return (
      <div className="min-h-screen bg-cream-100 flex items-center justify-center p-6">
        <SEOHead
          title={tr(lang, isAccessoryRoute ? 'seo.accessoryDetailTitle' : 'seo.readyMadeDetailTitle')}
          description={tr(lang, isAccessoryRoute ? 'seo.accessoryDetailDesc' : 'seo.readyMadeDetailDesc')}
          lang={lang}
        />
        <div className="flex flex-col items-center gap-3">
          <div className="w-10 h-10 border-4 border-purple-950 border-t-transparent rounded-full animate-spin" />
          <p className="text-sm font-semibold text-purple-950/70">
            {isAccessoryRoute
              ? t('Loading Item Details...', 'পণ্যের বিবরণ লোড হচ্ছে...')
              : t('Loading Ready-Made Garment...', 'পোশাকের বিবরণ লোড হচ্ছে...')}
          </p>
        </div>
      </div>
    );
  }

  if (error || !product) {
    return (
      <div className="min-h-screen bg-cream-100 flex items-center justify-center p-6">
        <SEOHead
          title={tr(lang, 'seo.notFoundTitle')}
          description={tr(lang, 'seo.notFoundDesc')}
          lang={lang}
          noIndex
        />
        <div className="bg-cream-50 p-8 rounded-2xl border border-cream-300 max-w-md w-full text-center space-y-4 shadow-sm">
          <AlertCircle className="w-12 h-12 text-rose-600 mx-auto" />
          <h2 className="text-lg font-bold text-purple-950">
            {t('Product Not Found', 'পণ্যটি খুঁজে পাওয়া যায়নি')}
          </h2>
          <p className="text-xs text-[#434C5E]">
            {error ||
              (isAccessoryRoute
                ? t(
                    'The requested item could not be retrieved.',
                    'অনুরোধকৃত অন্যান্য পণ্যটি খুঁজে পাওয়া যায়নি।'
                  )
                : t(
                    'The requested ready-made item could not be retrieved.',
                    'অনুরোধকৃত রেডিমেড পণ্যটি খুঁজে পাওয়া যায়নি।'
                  ))}
          </p>
          <button
            onClick={() => goBack(getCatalogUrl(catalogBasePath))}
            className="px-5 py-2.5 bg-purple-950 text-cream-50 rounded-xl text-xs font-bold hover:bg-purple-900 transition-colors cursor-pointer min-h-[42px]"
          >
            {isAccessoryRoute
              ? t('Return to Others Catalog', 'অন্যান্য ক্যাটালগে ফিরুন')
              : t('Return to Clothes Catalog', 'পোশাক ক্যাটালগে ফিরুন')}
          </button>
        </div>
      </div>
    );
  }

  const variants = product.variants || [];
  const hasSizeChart = Array.isArray(product.size_chart) && product.size_chart.length > 0;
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
  const liveUnitPrice = basePrice + variantAdjustment;
  const liveTotalPrice = liveUnitPrice * quantity;

  // Single-source-of-truth delivery fee config & live calculation
  const deliveryConfig = resolveEffectiveDeliveryConfig(shopSettings);
  const deliveryPolicyText = buildDeliveryPolicyText(lang, deliveryConfig, {
    radiusKm: Number(shopSettings?.pickupServiceRadiusKm ?? 3),
  });
  const liveDeliveryPreview = calculateDeliveryCharge({
    district: 'Chattogram',
    subtotal: liveTotalPrice,
    orderType: 'ready_made',
    settings: shopSettings,
  });

  const deliveryTimeLabel = formatDeliveryTimelineLine(lang);

  const availableSizes = product.available_sizes || [];
  const hideRedundantSizeSelector = isAccessoryRoute && availableSizes.length <= 1 && !hasSizeChart;
  const formatOptionLabel = (val: string) =>
    val === 'Standard' ? t('Standard', 'স্ট্যান্ডার্ড') : val;
  const displaySelectedSize = formatOptionLabel(selectedSize);

  const handleAddToCart = (openCheckout = false) => {
    if (!activeVariant || isOutOfStock) {
      showTransientNotice(
        hideRedundantSizeSelector
          ? t(
              'This color option is currently out of stock.',
              'এই রঙের পণ্যটি বর্তমানে স্টকে নেই।'
            )
          : t(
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
      [],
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
      const variantTag = hideRedundantSizeSelector
        ? activeVariant.color || formatOptionLabel(activeVariant.size)
        : formatOptionLabel(activeVariant.size);
      toast.success(
        t(
          `Added ${product.name_en} (${variantTag}) to cart`,
          `${product.name_bn || product.name_en} (${variantTag}) কার্টে যোগ হয়েছে`
        )
      );
    }
  };

  const productSeoTitle = `${
    lang === 'bn' ? product.name_bn || product.name_en : product.name_en
  } | ${tr(lang, 'seo.brandSuffix')}`;
  const productSeoDesc =
    (lang === 'bn' ? product.description_bn || product.description_en : product.description_en) ||
    tr(lang, isAccessoryRoute ? 'seo.accessoryDetailDesc' : 'seo.readyMadeDetailDesc');

  return (
    <div className="min-h-screen bg-cream-100/70 pb-24 md:pb-20">
      <SEOHead
        title={productSeoTitle}
        description={productSeoDesc}
        lang={lang}
        ogImage={activeImage || product.primary_image || fallbackImage}
        noIndex={product.status !== 'published'}
      />
      {product.status !== 'published' && (
        <div className="bg-amber-50 border-b border-amber-300 text-amber-950">
          <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs font-semibold">
            <span className="inline-flex items-center gap-2">
              <AlertCircle className="w-4 h-4 text-amber-700 shrink-0" />
              {product.status === 'archived'
                ? t(
                    'Archived Preview (Admin/Staff Only) — This product is hidden from public visitors.',
                    'আর্কাইভ প্রিভিউ (শুধুমাত্র অ্যাডমিন/স্টাফ) — এই পণ্যটি সাধারণ গ্রাহকদের কাছে অদৃশ্য।'
                  )
                : t(
                    'Draft Preview (Admin/Staff Only) — This product is hidden from public visitors until published.',
                    'ড্রাফট প্রিভিউ (শুধুমাত্র অ্যাডমিন/স্টাফ) — পাবলিশ না করা পর্যন্ত এই পণ্যটি সাধারণ গ্রাহকদের কাছে অদৃশ্য।'
                  )}
            </span>
          </div>
        </div>
      )}
      {/* Breadcrumbs */}
      <div className="bg-cream-50 border-b border-cream-300">
        <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 py-2.5 sm:py-3 text-xs text-[#434C5E] flex items-center gap-1.5 overflow-x-auto no-scrollbar">
          <button
            type="button"
            onClick={() => goBack(getCatalogUrl(catalogBasePath))}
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
            onClick={() => navigate(getCatalogUrl(catalogBasePath))}
            className="hover:text-purple-950 transition-colors cursor-pointer shrink-0 font-medium"
          >
            {isAccessoryRoute ? t('Others', 'অন্যান্য') : t('Clothes', 'পোশাক')}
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
            {(() => {
              const activeImageMeta = galleryImages.find((img) => img.image_url === activeImage);
              const activeImageAlt =
                lang === 'bn'
                  ? activeImageMeta?.alt_bn || activeImageMeta?.alt_en || product.name_bn || product.name_en
                  : activeImageMeta?.alt_en || product.name_en;
              const referenceImageMeta =
                galleryImages.find((img) => img.is_primary) || galleryImages[0];
              const referenceColorName =
                referenceImageMeta?.color ||
                variants.find((v) => v.image_url === referenceImageMeta?.image_url)?.color ||
                '';
              const selectedColorHex =
                activeVariant?.color_code ||
                product.available_colors?.find(
                  (c) => c.name.toLowerCase() === selectedColor.toLowerCase()
                )?.hex ||
                '#334155';

              const handleThumbnailSelect = (img: (typeof galleryImages)[number]) => {
                setActiveImage(img.image_url);
                setShowReferencePhoto(true);
                const matchedColor =
                  img.color ||
                  variants.find(
                    (v) =>
                      (v.image_url === img.image_url || v.image_id === img.id) &&
                      getVariantAvailableStock(v) > 0
                  )?.color;
                if (
                  matchedColor &&
                  matchedColor.toLowerCase() !== selectedColor.toLowerCase()
                ) {
                  handleSelectColor(matchedColor);
                }
              };

              const showingColorPlaceholder = isSelectedColorMissingPhoto && !showReferencePhoto;

              return (
                <>
                  {/* Primary Main Image Frame */}
                  <div
                    onClick={() => {
                      if (!showingColorPlaceholder) setLightboxOpen(true);
                    }}
                    className={`relative aspect-[4/3] sm:aspect-3/4 rounded-2xl overflow-hidden bg-cream-50 border border-cream-300 shadow-sm group ${
                      showingColorPlaceholder ? 'cursor-default' : 'cursor-zoom-in'
                    }`}
                  >
                    {showingColorPlaceholder ? (
                      <div className="w-full h-full flex flex-col items-center justify-center p-6 sm:p-8 text-center bg-gradient-to-b from-cream-50 to-cream-200/70">
                        <div
                          className="w-24 h-24 sm:w-28 sm:h-28 rounded-full border-4 border-white shadow-lg ring-1 ring-black/15 mb-4"
                          style={{ backgroundColor: selectedColorHex }}
                          aria-label={selectedColor}
                        />
                        <span className="text-xs font-bold uppercase tracking-wider text-purple-950/60">
                          {t('Selected Color', 'নির্বাচিত রং')}
                        </span>
                        <p className="text-lg sm:text-xl font-extrabold text-purple-950 font-serif-title mt-0.5">
                          {selectedColor}
                        </p>
                        <p className="text-xs sm:text-sm text-[#434C5E] max-w-xs mt-2 leading-relaxed">
                          {t(
                            `A separate photo for ${selectedColor} is not available yet. You can still order this color or view the reference design photo.`,
                            `"${selectedColor}" রঙের আলাদা ছবি এখনো যুক্ত হয়নি। আপনি এই রঙেই অর্ডার করতে পারবেন অথবা রেফারেন্স ডিজাইনের ছবি দেখতে পারবেন।`
                          )}
                        </p>
                        {referenceImageMeta && (
                          <button
                            type="button"
                            onClick={() => {
                              setActiveImage(referenceImageMeta.image_url);
                              setShowReferencePhoto(true);
                            }}
                            className="mt-4 inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-cream-50 hover:bg-cream-200 text-purple-950 border border-cream-300 shadow-xs text-xs font-bold cursor-pointer transition-colors min-h-[40px]"
                          >
                            <ZoomIn className="w-3.5 h-3.5" />
                            <span>
                              {referenceColorName
                                ? t(
                                    `View ${referenceColorName} Reference Photo`,
                                    `${referenceColorName} রেফারেন্স ছবি দেখুন`
                                  )
                                : t('View Reference Photo', 'রেফারেন্স ছবি দেখুন')}
                            </span>
                          </button>
                        )}
                      </div>
                    ) : (
                      <img
                        src={activeImage}
                        alt={activeImageAlt}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover object-center group-hover:scale-102 transition-transform duration-500"
                        onError={(e) => {
                          const img = e.currentTarget;
                          if (!img.dataset.fallbackApplied) {
                            img.dataset.fallbackApplied = '1';
                            img.src = fallbackImage;
                          }
                        }}
                      />
                    )}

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

                    {/* Transparent reference-photo label when viewing another color's photo */}
                    {isSelectedColorMissingPhoto && showReferencePhoto && referenceColorName && (
                      <div className="absolute bottom-3 left-3 px-3 py-1.5 rounded-xl bg-purple-950/90 text-cream-50 text-xs font-semibold backdrop-blur-xs max-w-[65%] truncate">
                        {t(
                          `Reference photo (${referenceColorName})`,
                          `রেফারেন্স ছবি (${referenceColorName})`
                        )}
                      </div>
                    )}

                    {!showingColorPlaceholder && (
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
                    )}
                  </div>

                  {/* Viewport-Centered Gallery Lightbox */}
                  {lightboxOpen && !showingColorPlaceholder && (
                    <ViewportPortal onClose={() => setLightboxOpen(false)}>
                      <div
                        className="fixed inset-0 z-[80] bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-3 sm:p-6 overscroll-contain animate-fadeIn"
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
                                {activeImageAlt}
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
                              alt={activeImageAlt}
                              referrerPolicy="no-referrer"
                              className="max-h-[65dvh] w-auto max-w-full object-contain rounded-xl border border-cream-300 bg-white shadow-xs"
                              onError={(e) => {
                                const img = e.currentTarget;
                                if (!img.dataset.fallbackApplied) {
                                  img.dataset.fallbackApplied = '1';
                                  img.src = fallbackImage;
                                }
                              }}
                            />
                          </div>

                          {galleryImages.length > 1 && (
                            <div className="px-5 py-3 border-t border-cream-300 bg-cream-50 flex items-center gap-2 overflow-x-auto shrink-0">
                              {galleryImages.map((img) => {
                                const thumbLabel =
                                  lang === 'bn'
                                    ? img.alt_bn || img.alt_en || product.name_bn || product.name_en
                                    : img.alt_en || product.name_en;
                                return (
                                  <button
                                    key={img.id}
                                    type="button"
                                    onClick={() => handleThumbnailSelect(img)}
                                    aria-label={thumbLabel}
                                    title={thumbLabel}
                                    className={`w-14 h-16 rounded-lg overflow-hidden border-2 shrink-0 cursor-pointer transition-all ${
                                      activeImage === img.image_url
                                        ? 'border-purple-950 ring-2 ring-purple-950/20'
                                        : 'border-cream-300 opacity-70 hover:opacity-100'
                                    }`}
                                  >
                                    <img
                                      src={img.image_url}
                                      alt={thumbLabel}
                                      referrerPolicy="no-referrer"
                                      className="w-full h-full object-cover"
                                    />
                                  </button>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      </div>
                    </ViewportPortal>
                  )}

                  {/* Thumbnail Carousel */}
                  {galleryImages.length > 1 && (
                    <div className="flex items-center gap-2.5 overflow-x-auto pb-1">
                      {galleryImages.map((img) => {
                        const thumbLabel =
                          lang === 'bn'
                            ? img.alt_bn || img.alt_en || product.name_bn || product.name_en
                            : img.alt_en || product.name_en;
                        const isActiveThumb = !showingColorPlaceholder && activeImage === img.image_url;
                        return (
                          <button
                            key={img.id}
                            type="button"
                            onClick={() => handleThumbnailSelect(img)}
                            aria-label={thumbLabel}
                            title={thumbLabel}
                            className={`relative flex flex-col items-center rounded-xl overflow-hidden border-2 transition-all shrink-0 bg-cream-50 cursor-pointer ${
                              isActiveThumb
                                ? 'border-purple-950 shadow-md ring-2 ring-purple-950/20'
                                : 'border-cream-300 opacity-75 hover:opacity-100'
                            }`}
                          >
                            <div className="w-16 h-16 sm:w-20 sm:h-20 overflow-hidden bg-cream-100">
                              <img
                                src={img.image_url}
                                alt={thumbLabel}
                                referrerPolicy="no-referrer"
                                className="w-full h-full object-cover"
                                onError={(e) => {
                                  const el = e.currentTarget;
                                  if (!el.dataset.fallbackApplied) {
                                    el.dataset.fallbackApplied = '1';
                                    el.src = fallbackImage;
                                  }
                                }}
                              />
                            </div>
                            {img.color && (
                              <span className="w-full px-1.5 py-0.5 text-[10px] font-semibold text-purple-950 bg-cream-100 border-t border-cream-200 truncate max-w-[80px] text-center">
                                {img.color}
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </>
              );
            })()}
          </div>

          {/* Right Product Configurator Column (lg:col-span-6) */}
          <div className="lg:col-span-6 space-y-4 sm:space-y-6">
            {/* Title & Metadata */}
            <div className="bg-cream-50 p-4 sm:p-6 lg:p-7 rounded-2xl border border-cream-300 shadow-2xs space-y-3 lg:space-y-4">
              <div className="flex items-center justify-between gap-2 text-xs lg:text-[14px] text-[#434C5E]">
                <span className="font-bold text-purple-950 tracking-wide">
                  {localizedCategory}
                </span>

                {product.review_count > 0 && Number.isFinite(Number(product.rating)) && Number(product.rating) > 0 && (
                  <div className="flex items-center gap-1.5 text-purple-950 tabular-nums">
                    <div className="flex items-center text-amber-500">
                      <Star className="w-4 h-4 fill-amber-500" />
                      <span className="font-bold ml-1 text-purple-950">
                        {Number(product.rating).toFixed(1)}
                      </span>
                    </div>
                    <span className="text-purple-950/40">·</span>
                    <span className="text-purple-950/70 font-medium">
                      {product.review_count} {t('verified reviews', 'টি রিভিউ')}
                    </span>
                  </div>
                )}
              </div>

              <div className="flex items-start justify-between gap-3">
                <h1 className="text-xl sm:text-2xl lg:text-3xl font-extrabold text-purple-950 font-serif-title leading-tight">
                  {lang === 'bn' ? product.name_bn : product.name_en}
                </h1>
                <WishlistDetailButton product={product} />
              </div>

              <p className="text-sm lg:text-base text-purple-950/75 leading-relaxed">
                {lang === 'bn' ? product.description_bn : product.description_en}
              </p>

              {/* Price Display */}
              <div className="pt-2 lg:pt-3 border-t border-cream-200 flex items-baseline gap-3 tabular-nums">
                <div className="text-2xl sm:text-3xl lg:text-[32px] font-extrabold text-purple-950 font-mono">
                  {formatPrice(liveUnitPrice)}
                </div>
                {product.sale_price && product.sale_price < product.base_price && (
                  <div className="text-sm lg:text-base text-purple-950/40 line-through font-mono">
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
                      {hideRedundantSizeSelector
                        ? t(
                            'Currently Out of Stock in this color',
                            'এই রঙে বর্তমানে স্টক শেষ'
                          )
                        : t(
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
            {(!hideRedundantSizeSelector ||
              (product.available_colors && product.available_colors.length > 0) ||
              addNotice) && (
            <div className="bg-cream-50 p-4 sm:p-6 lg:p-7 rounded-2xl border border-cream-300 shadow-2xs space-y-5">
              {/* Variant Auto-Switch / Stock Notice */}
              {addNotice && (
                <div className="p-3 bg-amber-50 border border-amber-200 text-xs text-amber-900 rounded-xl flex items-center gap-2 animate-fadeIn">
                  <AlertCircle className="w-4 h-4 text-amber-600 shrink-0" />
                  <span>{addNotice}</span>
                </div>
              )}

              {/* Size / Option Selector (auto-hidden on single-option accessories to save mobile space) */}
              {!hideRedundantSizeSelector && (
              <div>
                <div className="flex items-center justify-between mb-2">
                  <span className="text-xs font-bold text-purple-950 tracking-wide">
                    {isAccessoryRoute
                      ? t('Select Size / Edition', 'সাইজ / সংস্করণ নির্বাচন করুন')
                      : t('Select Size', 'সাইজ নির্বাচন করুন')}
                    :{' '}
                    <strong className="text-purple-950">{displaySelectedSize}</strong>
                  </span>
                  {(!isAccessoryRoute || hasSizeChart) && (
                    <button
                      type="button"
                      onClick={() => setSizeChartOpen(true)}
                      className="text-xs text-purple-900 hover:text-purple-950 font-bold flex items-center gap-1 hover:underline cursor-pointer"
                    >
                      <Ruler className="w-3.5 h-3.5" />
                      <span>{t('Size Chart', 'সাইজ চার্ট')}</span>
                    </button>
                  )}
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
                            : formatOptionLabel(size)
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
                        {formatOptionLabel(size)}
                      </button>
                    );
                  })}
                </div>
              </div>
              )}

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

            </div>
            )}

            {/* Quantity and Actions Bar */}
            <div className="bg-cream-50 p-4 sm:p-6 lg:p-7 rounded-2xl border border-cream-300 shadow-sm space-y-4 lg:space-y-5">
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
                  <span className="px-4 text-xs lg:text-[15px] font-bold text-purple-950 min-w-[32px] text-center tabular-nums">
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
                  <span className="text-xs lg:text-[14px] text-purple-950/70 block">
                    {t('Total for', 'মোট')} {quantity} {t('piece(s)', 'টি')}
                  </span>
                  <span className="text-xl sm:text-2xl lg:text-[26px] font-extrabold text-purple-950 font-mono">
                    {formatPrice(liveTotalPrice)}
                  </span>
                </div>
              </div>

              {/* Action Buttons */}
              <div className="grid grid-cols-2 gap-2 sm:gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => handleAddToCart(false)}
                  disabled={isOutOfStock}
                  className="py-3.5 px-2.5 sm:px-4 bg-cream-200 hover:bg-cream-300 border border-cream-300 disabled:opacity-40 text-purple-950 rounded-xl text-sm lg:text-[15.5px] font-bold shadow-2xs hover:shadow-xs transition-all flex items-center justify-center gap-1.5 sm:gap-2 cursor-pointer min-h-[44px] min-w-0 whitespace-nowrap"
                >
                  <ShoppingBag className="w-4 h-4 shrink-0" />
                  <span className="truncate">{t('Add to Cart', 'কার্টে যোগ করুন')}</span>
                </button>

                <button
                  type="button"
                  onClick={() => handleAddToCart(true)}
                  disabled={isOutOfStock}
                  className="py-3.5 px-2.5 sm:px-4 bg-purple-950 hover:bg-purple-900 disabled:opacity-40 text-cream-50 rounded-xl text-sm lg:text-[15.5px] font-bold shadow-md hover:shadow-lg transition-all flex items-center justify-center gap-1.5 sm:gap-2 cursor-pointer min-h-[44px] min-w-0 whitespace-nowrap"
                >
                  <Sparkles className="w-4 h-4 shrink-0" />
                  <span className="truncate">{t('Buy Now', 'এখনই অর্ডার')}</span>
                </button>
              </div>

              {/* Assurances (Live store delivery charge & return policy) */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 lg:gap-3 pt-3 border-t border-cream-200 text-xs lg:text-[14px] text-purple-950/75">
                <div className="flex items-center gap-1.5">
                  <Truck className="w-3.5 h-3.5 text-purple-800 shrink-0" />
                  <span className="tabular-nums">
                    {deliveryPolicyText.compactSummary}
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
                  {isAccessoryRoute
                    ? t('Material & Craft', 'উপাদান ও কারুকাজ')
                    : t('Fabric Specs', 'কাপড়ের বিবরণ')}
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
                  {isAccessoryRoute
                    ? t('Care Guide', 'যত্ন নির্দেশিকা')
                    : t('Wash & Care', 'যত্ন নির্দেশিকা')}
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

              <div className="p-4 sm:p-5 text-sm text-purple-950/80 leading-relaxed">
                {activeTab === 'fabric' && (
                  <p>
                    {lang === 'bn'
                      ? product.fabric_description_bn || product.fabric_description
                      : product.fabric_description}
                  </p>
                )}
                {activeTab === 'care' && (
                  <p>
                    {lang === 'bn'
                      ? product.care_instructions_bn || product.care_instructions
                      : product.care_instructions}
                  </p>
                )}
                {activeTab === 'delivery' && (
                  <div className="space-y-3">
                    <div className="rounded-xl bg-cream-100/80 border border-cream-300 p-3 space-y-1.5 text-xs sm:text-sm">
                      <p className="font-bold text-purple-950">
                        {t('Delivery Charges', 'ডেলিভারি চার্জ')}
                      </p>
                      <ul className="space-y-1 text-purple-950/85 tabular-nums">
                        <li>• {deliveryPolicyText.chattogramTitle}</li>
                        <li>• {deliveryPolicyText.dhakaTitle}</li>
                        <li>• {deliveryPolicyText.outsideTitle}</li>
                        <li className="font-semibold text-emerald-800">
                          • {deliveryPolicyText.freeDeliveryLabel}
                        </li>
                      </ul>
                      {liveDeliveryPreview.waivedByFreeThreshold && (
                        <p className="text-xs font-semibold text-emerald-700 pt-1">
                          {t(
                            'Your current selection qualifies for FREE (৳0) delivery nationwide.',
                            'আপনার নির্বাচিত অর্ডারটি সারাদেশে ফ্রি (৳০) ডেলিভারির যোগ্য।'
                          )}
                        </p>
                      )}
                    </div>
                    <p>
                      <strong>{t('Dispatch Time:', 'ডেলিভারি সময়:')}</strong> {deliveryTimeLabel}
                    </p>
                    <p>
                      <strong>{t('Return Policy:', 'রিটার্ন পলিসি:')}</strong>{' '}
                      {lang === 'bn' ? product.return_policy_bn : product.return_policy_en}
                    </p>
                    <p>
                      {t(
                        'Ready-made garments and accessories are eligible for a 7-day size exchange if unworn with original tags (custom free alteration applies to custom tailoring orders only).',
                        'রেডিমেড পোশাক ও অ্যাক্সেসরিজ অব্যবহৃত ও মূল ট্যাগ অক্ষত থাকলে ৭ দিনের মধ্যে সাইজ এক্সচেঞ্জ করা যাবে (ফ্রি অলটারেশন শুধু কাস্টম টেইলারিং অর্ডারের জন্য প্রযোজ্য)।'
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
                <h3 className="text-xl sm:text-2xl font-bold text-purple-950 font-serif-title">
                  {t('You May Also Like', 'সম্পর্কিত আরও কালেকশন')}
                </h3>
                <p className="text-xs text-[#434C5E]">
                  {isAccessoryRoute
                    ? t(
                        'Curated leather goods & wardrobe essentials from the atelier',
                        'অ্যাটেলিয়ারের বাছাইকৃত প্রিমিয়াম অন্যান্য কালেকশন'
                      )
                    : t(
                        'Hand-picked complementary garments from the atelier',
                        'একই ক্যাটাগরির আরও আকর্ষণীয় রেডিমেড পোশাক'
                      )}
                </p>
              </div>
              <button
                type="button"
                onClick={() => navigate(catalogBasePath)}
                className="text-sm font-bold text-purple-950 hover:underline shrink-0 cursor-pointer"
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
