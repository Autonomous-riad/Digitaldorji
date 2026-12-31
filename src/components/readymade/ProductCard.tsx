import React, { useState, useRef, useEffect } from 'react';
import { toast } from 'sonner';
import { 
  Sparkles, 
  Clock, 
  Star, 
  Check, 
  AlertTriangle,
  SlidersHorizontal,
  ShoppingBag,
  Plus,
  Heart
} from 'lucide-react';
import { ReadyMadeProduct } from '../../types/readyMade';
import { useTailor } from '../../context/TailorContext';
import { useRouter } from '../../context/RouterContext';
import { useReadyMadeCart } from '../../context/ReadyMadeCartContext';
import { useWishlist } from '../../context/WishlistContext';
import { formatBDT } from '../../utils/currency';
import { getReadyMadeAvailabilityStatus } from '../../utils/stockAvailability';

interface ProductCardProps {
  product: ReadyMadeProduct;
  priority?: boolean;
  categoryNameBn?: string;
}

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

export const ProductCard: React.FC<ProductCardProps> = ({ product, priority = false, categoryNameBn }) => {
  const { t, lang } = useTailor();
  const { navigate } = useRouter();
  const { addToCart } = useReadyMadeCart();
  const { isWishlisted, toggleWishlist } = useWishlist();
  const savedInWishlist = isWishlisted(product.id);
  const [justAdded, setJustAdded] = useState(false);
  const addedTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (addedTimerRef.current) window.clearTimeout(addedTimerRef.current);
    };
  }, []);

  const isSale = product.sale_price !== null && product.sale_price < product.base_price;
  const discountPercent = isSale
    ? Math.round(((product.base_price - product.sale_price!) / product.base_price) * 100)
    : 0;

  const stockStatus = getReadyMadeAvailabilityStatus(product.total_stock ?? 10);
  const isLowStock = stockStatus.tier === 'limited_stock';
  const isOutOfStock = stockStatus.tier === 'out_of_stock';

  const isAccessory = product.department === 'accessories';
  const detailPath = isAccessory ? `/accessories/${product.slug}` : `/ready-made/${product.slug}`;
  const fallbackImage = isAccessory ? '/images/accessories/wallet.jpg' : '/images/ready-made/panjabi-front.jpg';
  const primaryImageObj =
    product.images?.find((img) => img.is_primary) || product.images?.[0];
  const primaryImage = product.primary_image || primaryImageObj?.image_url || fallbackImage;
  const primaryImageAlt =
    lang === 'bn'
      ? primaryImageObj?.alt_bn || primaryImageObj?.alt_en || product.name_bn || product.name_en
      : primaryImageObj?.alt_en || product.name_en;

  const localizedCategory =
    lang === 'bn'
      ? categoryNameBn || CATEGORY_BN_MAP[(product.category_slug || '').toLowerCase()] || product.category
      : product.category;

  const formatOptionLabel = (val: string) =>
    val === 'Standard' ? t('Standard', 'স্ট্যান্ডার্ড') : val;

  const sizes = product.available_sizes || [];
  const localizedSizes = sizes.map(formatOptionLabel);
  const sizeSummary =
    localizedSizes.length > 3
      ? `${localizedSizes.slice(0, 3).join(', ')} +${localizedSizes.length - 3}`
      : localizedSizes.length > 0
      ? localizedSizes.join(', ')
      : isAccessory
      ? t('Standard', 'স্ট্যান্ডার্ড')
      : 'S-XL';

  const activeVariants = (product.variants || []).filter((v) => v.active !== false);
  const distinctOptionSizes = Array.from(
    new Set((activeVariants.length > 0 ? activeVariants.map((v) => v.size) : sizes).filter(Boolean))
  );
  const defaultQuickVariant = activeVariants.find(
    (v) => Math.max(0, v.stock_quantity - (v.reserved_quantity || 0)) > 0
  );
  const canQuickAdd = Boolean(
    isAccessory && !isOutOfStock && distinctOptionSizes.length <= 1 && defaultQuickVariant
  );

  const handleQuickAdd = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (isOutOfStock) return;
    if (!canQuickAdd || !defaultQuickVariant) {
      toast.info(
        t('Please select your preferred option first.', 'অনুগ্রহ করে আগে পছন্দের অপশন বেছে নিন।')
      );
      navigate(detailPath);
      return;
    }
    const res = addToCart(product, defaultQuickVariant, [], 1, false);
    if (!res.success) {
      toast.error(
        res.message || t('Could not add to cart.', 'কার্টে যোগ করা যায়নি।')
      );
      return;
    }
    setJustAdded(true);
    if (addedTimerRef.current) window.clearTimeout(addedTimerRef.current);
    addedTimerRef.current = window.setTimeout(() => setJustAdded(false), 1600);
    toast.success(
      t(
        `Added ${product.name_en} (${defaultQuickVariant.color || defaultQuickVariant.size}) to cart`,
        `${product.name_bn || product.name_en} কার্টে যোগ হয়েছে`
      )
    );
  };

  return (
    <div 
      className="chrome-optimize-render group bg-cream-50 rounded-xl sm:rounded-2xl border border-cream-300 overflow-hidden hover:shadow-lg lg:hover:-translate-y-0.5 hover:border-purple-950 transition-all duration-200 flex flex-col h-full active:scale-[0.99] text-left shadow-2xs"
    >
      {/* Product Image Stage - Aspect 4/3 identical to tailoring ItemCard */}
      <div 
        onClick={() => navigate(detailPath)}
        className="relative w-full aspect-[4/3] bg-cream-100 overflow-hidden shrink-0 cursor-pointer"
      >
        <img
          src={primaryImage}
          alt={primaryImageAlt}
          loading={priority ? 'eager' : 'lazy'}
          decoding={priority ? 'sync' : 'async'}
          fetchPriority={priority ? 'high' : 'auto'}
          referrerPolicy="no-referrer"
          className="w-full h-full object-cover object-center group-hover:scale-105 transition-transform duration-500 ease-out"
          onError={(e) => {
            const img = e.currentTarget;
            if (!img.dataset.fallbackApplied) {
              img.dataset.fallbackApplied = '1';
              img.src = fallbackImage;
            }
          }}
        />

        {/* Top Badges (Simplified on <sm to prevent corner collision on 2-col mobile cards) */}
        <div className="absolute top-2 left-2 sm:top-2.5 sm:left-2.5 flex flex-col gap-1 z-10">
          {isSale && (
            <span className="px-2 py-0.5 bg-rose-600 text-white text-xs font-bold rounded-md shadow-sm tracking-wide tabular-nums whitespace-nowrap">
              {discountPercent}% {t('OFF', 'ছাড়')}
            </span>
          )}

          {product.featured && (
            <span className={`${isSale ? 'hidden sm:flex' : 'flex'} px-2 py-0.5 bg-amber-500 text-purple-950 text-xs font-bold rounded-md shadow-sm items-center gap-1 whitespace-nowrap`}>
              <Sparkles className="w-3 h-3 text-purple-950 shrink-0" />
              <span>{t('Featured', 'বিশেষ')}</span>
            </span>
          )}
        </div>

        {/* Stock Status Badge (Top-right: urgent states always visible; routine In Stock desktop-only) */}
        <div className="absolute top-2 right-2 sm:top-2.5 sm:right-2.5 z-10">
          {isOutOfStock ? (
            <span className="px-2 py-0.5 bg-purple-950/95 text-cream-50 text-xs font-bold rounded-md shadow-xs whitespace-nowrap">
              {t('Sold Out', 'স্টক শেষ')}
            </span>
          ) : isLowStock ? (
            <span className="px-2 py-0.5 bg-amber-500 text-purple-950 text-xs font-bold rounded-md flex items-center gap-1 shadow-xs whitespace-nowrap">
              <AlertTriangle className="w-3 h-3 shrink-0" />
              <span className="sm:hidden">{t(stockStatus.compactEn, stockStatus.compactBn)}</span>
              <span className="hidden sm:inline">{t(stockStatus.labelEn, stockStatus.labelBn)}</span>
            </span>
          ) : (
            <span className="hidden sm:flex px-2 py-0.5 bg-emerald-700/95 text-white text-xs font-semibold rounded-md items-center gap-1 shadow-xs whitespace-nowrap">
              <Check className="w-3 h-3 shrink-0" />
              <span>{t('In Stock', 'স্টকে আছে')}</span>
            </span>
          )}
        </div>

        {/* Wishlist Heart Toggle (Bottom-right of image stage) */}
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            const added = toggleWishlist(product);
            toast.success(
              added
                ? t('Saved to wishlist', 'উইশলিস্টে সংরক্ষিত হয়েছে')
                : t('Removed from wishlist', 'উইশলিস্ট থেকে সরানো হয়েছে')
            );
          }}
          aria-label={
            savedInWishlist
              ? t(`Remove ${product.name_en} from wishlist`, `${product.name_bn || product.name_en} উইশলিস্ট থেকে সরান`)
              : t(`Save ${product.name_en} to wishlist`, `${product.name_bn || product.name_en} উইশলিস্টে রাখুন`)
          }
          title={savedInWishlist ? t('Saved in wishlist', 'উইশলিস্টে আছে') : t('Save to wishlist', 'উইশলিস্টে রাখুন')}
          className={`absolute bottom-2 right-2 sm:bottom-2.5 sm:right-2.5 z-10 w-8 h-8 rounded-full border shadow-xs flex items-center justify-center transition-colors cursor-pointer ${
            savedInWishlist
              ? 'bg-rose-50 border-rose-300 text-rose-600'
              : 'bg-cream-50/90 hover:bg-cream-50 border-cream-300 text-purple-950/75 hover:text-rose-600'
          }`}
        >
          <Heart className={`w-4 h-4 ${savedInWishlist ? 'fill-rose-600' : ''}`} />
        </button>
      </div>

      {/* Product Body: flex-1 column with compact padding matching ItemCard */}
      <div className="p-2 sm:p-2.5 lg:p-4 flex-1 flex flex-col justify-between space-y-1 sm:space-y-1.5 lg:space-y-3">
        <div className="space-y-1 lg:space-y-2">
          {/* Category & Rating Subheader (rating shown only when verified reviews exist) */}
          <div className="flex items-center justify-between text-[11px] lg:text-[13px] leading-tight font-semibold text-[#3B4454] tracking-wide line-clamp-1">
            <span className="truncate">{localizedCategory}</span>
            {product.review_count > 0 && Number.isFinite(Number(product.rating)) && Number(product.rating) > 0 && (
              <div className="flex items-center gap-0.5 text-purple-950 font-sans font-bold shrink-0 ml-1 tabular-nums">
                <Star className="w-3 h-3 lg:w-3.5 lg:h-3.5 text-amber-500 fill-amber-500" />
                <span>{Number(product.rating).toFixed(1)}</span>
                <span className="text-[11px] lg:text-[13px] text-[#4B5565] hidden xs:inline">({product.review_count})</span>
              </div>
            )}
          </div>

          {/* Title Area (active language only) */}
          <div className="flex flex-col justify-start lg:gap-0.5">
            <h3 
              onClick={() => navigate(detailPath)}
              className="font-bold text-xs sm:text-sm lg:text-[17px] font-serif-title text-purple-950 leading-tight lg:leading-snug line-clamp-2 cursor-pointer group-hover:text-purple-800 transition-colors"
            >
              {lang === 'bn' ? product.name_bn || product.name_en : product.name_en}
            </h3>
          </div>

          {/* Description */}
          <p className="text-xs lg:text-[14.5px] text-[#364050] line-clamp-1 lg:line-clamp-2 leading-tight lg:leading-relaxed hidden sm:block">
            {lang === 'bn' ? product.description_bn : product.description_en}
          </p>

          {/* Specs / Meta Container */}
          {/* Compact single-line summary on mobile */}
          <div className="sm:hidden flex items-center justify-between px-1.5 py-0.5 rounded-md bg-cream-200/90 border border-cream-300 text-[11px] leading-tight font-semibold text-purple-950">
            <span className="truncate">{sizeSummary}</span>
            <span className="text-cream-400 mx-1">·</span>
            <span className="shrink-0">{t('1–2d', '১–২ দিন')}</span>
          </div>
          {/* 2-box grid on tablet/desktop */}
          <div className="hidden sm:grid sm:grid-cols-2 sm:gap-1.5 lg:gap-2 text-[11px] lg:text-[13px] leading-tight">
            <div className="flex items-center justify-between px-2 py-1 lg:px-2.5 lg:py-1.5 rounded-md bg-cream-200/90 border border-cream-300">
              <span className="text-[#3B4454] font-medium truncate">
                {isAccessory ? t('Options:', 'অপশন:') : t('Sizes:', 'সাইজ:')}
              </span>
              <span className="font-bold text-purple-950 truncate ml-1">
                {sizeSummary}
              </span>
            </div>
            <div className="flex items-center justify-between px-2 py-1 lg:px-2.5 lg:py-1.5 rounded-md bg-cream-200/90 border border-cream-300">
              <span className="text-[#3B4454] font-medium truncate">{t('Dispatch:', 'ডেলিভারি:')}</span>
              <span className="font-bold text-purple-950 shrink-0 ml-1">
                {t('1–2 days', '১–২ দিন')}
              </span>
            </div>
          </div>
        </div>

        {/* Pricing and Action: bottom aligned with mt-auto */}
        <div className="mt-auto pt-1.5 lg:pt-3 border-t border-cream-300 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-1 sm:gap-1.5 lg:gap-2">
          <div className="flex flex-col gap-0.5 min-w-0">
            <span className="hidden sm:block text-[11px] lg:text-[13px] font-medium text-[#3B4454] leading-none lg:leading-snug">
              {isSale ? t('Offer', 'অফার মূল্য') : t('Price', 'মূল্য')}
            </span>
            <div className="flex flex-wrap items-baseline gap-x-1 gap-y-0.5 tabular-nums">
              <span className="text-xs sm:text-sm lg:text-[17px] font-extrabold text-purple-950 font-mono leading-tight shrink-0 whitespace-nowrap">
                {formatBDT(product.sale_price ?? product.base_price, { useBanglaNumerals: lang === 'bn' })}
              </span>
              {isSale && (
                <span className="text-[11px] lg:text-[13px] text-[#656B60] line-through font-mono leading-tight shrink-0 whitespace-nowrap">
                  {formatBDT(product.base_price, { useBanglaNumerals: lang === 'bn' })}
                </span>
              )}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-1 lg:gap-1.5 w-full sm:w-auto shrink-0">
            <button
              type="button"
              onClick={handleQuickAdd}
              disabled={isOutOfStock}
              aria-label={
                isOutOfStock
                  ? t(`${product.name_en} is sold out`, `${product.name_bn || product.name_en} স্টক শেষ`)
                  : t(`Add ${product.name_en} to cart`, `${product.name_bn || product.name_en} কার্টে যোগ করুন`)
              }
              className={`px-2 lg:px-3.5 py-1 lg:py-2 lg:min-h-[38px] rounded-lg text-xs lg:text-[14px] leading-tight font-bold transition-all flex items-center justify-center gap-1 shadow-xs active:scale-[0.98] duration-100 ease-out sm:min-w-[60px] lg:min-w-[74px] whitespace-nowrap ${
                isOutOfStock
                  ? 'bg-cream-300 text-purple-950/40 cursor-not-allowed'
                  : justAdded
                  ? 'bg-emerald-700 text-white cursor-pointer'
                  : 'bg-purple-950 hover:bg-purple-900 active:bg-purple-950 text-cream-50 cursor-pointer'
              }`}
            >
              {justAdded ? (
                <>
                  <Check className="w-3 h-3 lg:w-3.5 lg:h-3.5 shrink-0" />
                  <span>{t('Added', 'যুক্ত')}</span>
                </>
              ) : (
                <>
                  <Plus className="w-3 h-3 lg:w-3.5 lg:h-3.5 shrink-0" />
                  <span>{t('Add', 'যোগ')}</span>
                </>
              )}
            </button>
            <button
              type="button"
              onClick={() => navigate(detailPath)}
              disabled={isOutOfStock}
              aria-label={
                isOutOfStock
                  ? t(`${product.name_en} is sold out`, `${product.name_bn || product.name_en} স্টক শেষ`)
                  : t(`Buy ${product.name_en}`, `${product.name_bn || product.name_en} কিনুন`)
              }
              title={isOutOfStock ? t('Sold Out', 'স্টক শেষ') : t('Buy', 'কিনুন')}
              className={`px-2 lg:px-3.5 py-1 lg:py-2 lg:min-h-[38px] rounded-lg text-xs lg:text-[14px] leading-tight font-bold border transition-all flex items-center justify-center gap-1 shadow-xs active:scale-[0.98] duration-100 ease-out sm:min-w-[60px] lg:min-w-[74px] whitespace-nowrap ${
                isOutOfStock
                  ? 'bg-cream-200 border-cream-300 text-purple-950/40 cursor-not-allowed'
                  : 'bg-cream-200 hover:bg-cream-300 border-cream-300 text-purple-950 cursor-pointer'
              }`}
            >
              <ShoppingBag className="w-3 h-3 lg:w-3.5 lg:h-3.5 shrink-0" />
              <span>{t('Buy', 'কিনুন')}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
