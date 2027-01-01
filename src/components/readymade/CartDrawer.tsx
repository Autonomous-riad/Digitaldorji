import React, { useEffect, useState, useRef } from 'react';
import { toast } from 'sonner';
import {
  X,
  Trash2,
  Plus,
  Minus,
  ShoppingBag,
  ArrowRight,
  AlertCircle,
  Scissors,
  Layers,
  Shirt,
  Briefcase,
  Pencil,
  ChevronDown,
  ChevronUp,
  Truck,
  MapPin
} from 'lucide-react';
import { useReadyMadeCart } from '../../context/ReadyMadeCartContext';
import { useTailor } from '../../context/TailorContext';
import { useAuth } from '../../context/AuthContext';
import { useRouter } from '../../context/RouterContext';
import { ViewportPortal } from '../common/ViewportPortal';
import { formatBDT, toBengaliNumerals } from '../../utils/currency';
import { calculateCartTotalsSummary } from '../../utils/geoDistance';
import {
  calculateDeliveryCharge,
  resolveEffectiveDeliveryConfig,
  formatDeliveryFeeRangePreview,
  getStoredDeliveryDistrict,
  setStoredDeliveryDistrict
} from '../../config/deliveryFees';
import { BANGLADESH_64_DISTRICTS, DistrictGeo } from '../../data/bangladeshGeo';
import { fetchWithTimeout } from '../../services/api';
import { tr } from '../../i18n/translations';

const CART_PRIORITY_DISTRICTS = ['Chattogram', 'Dhaka', 'Gazipur', 'Narayanganj', 'Sylhet', "Cox's Bazar", 'Cumilla'];
const CART_ORDERED_DISTRICTS: DistrictGeo[] = [
  ...CART_PRIORITY_DISTRICTS
    .map((name) => BANGLADESH_64_DISTRICTS.find((d) => d.nameEn.toLowerCase() === name.toLowerCase()))
    .filter((d): d is DistrictGeo => Boolean(d)),
  ...BANGLADESH_64_DISTRICTS.filter(
    (d) => !CART_PRIORITY_DISTRICTS.some((p) => p.toLowerCase() === d.nameEn.toLowerCase())
  ).sort((a, b) => a.nameEn.localeCompare(b.nameEn)),
];

function matchDistrictGeoName(raw?: string | null): string {
  const norm = (raw || '').trim().toLowerCase();
  if (!norm) return '';
  if (norm === 'chittagong') return 'Chattogram';
  const found = BANGLADESH_64_DISTRICTS.find(
    (d) =>
      d.id === norm ||
      d.nameEn.toLowerCase() === norm ||
      d.nameBn.toLowerCase() === norm ||
      d.nameEn.toLowerCase().includes(norm)
  );
  return found ? found.nameEn : '';
}

export const CartDrawer: React.FC = () => {
  const {
    cart,
    cartCount,
    isCartOpen,
    setIsCartOpen,
    setIsCheckoutOpen,
    removeFromCart,
    updateQuantity,
    clearCart,
    subtotal,
    customizationSubtotal,
    couponDiscount,
    appliedCoupon,
    hasOwnFabricOrSampleInCart
  } = useReadyMadeCart();

  const { t, lang, loadTailoredItemForEdit, shopSettings } = useTailor();
  const { user } = useAuth();
  const { navigate } = useRouter();

  const [stockNotice, setStockNotice] = useState<string | null>(null);
  const [expandedItems, setExpandedItems] = useState<Record<string, boolean>>({});
  const [confirmClear, setConfirmClear] = useState(false);
  const [selectedDistrict, setSelectedDistrict] = useState<string>(() =>
    matchDistrictGeoName(getStoredDeliveryDistrict())
  );
  const clearTimerRef = useRef<number | null>(null);

  useEffect(() => {
    if (!isCartOpen) {
      setConfirmClear(false);
      if (clearTimerRef.current) {
        window.clearTimeout(clearTimerRef.current);
        clearTimerRef.current = null;
      }
      return;
    }

    // Sync any district picked in CheckoutModal
    const stored = matchDistrictGeoName(getStoredDeliveryDistrict());
    if (stored) {
      setSelectedDistrict(stored);
      return;
    }

    // Otherwise, if logged in, check default saved address district
    if (!user) return;
    let active = true;
    fetchWithTimeout('/api/customer/addresses', {
      timeoutMs: 12000,
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!active || !data || !Array.isArray(data.addresses) || data.addresses.length === 0) return;
        const defaultAddr = data.addresses.find((a: any) => a?.is_default) || data.addresses[0];
        const matched = matchDistrictGeoName(defaultAddr?.district);
        if (matched) {
          setSelectedDistrict((prev) => prev || matched);
        }
      })
      .catch(() => {
        // Non-blocking fallback to district range preview
      });

    return () => {
      active = false;
    };
  }, [isCartOpen, user]);

  useEffect(() => {
    if (cart.length === 0) {
      setConfirmClear(false);
    }
  }, [cart.length]);

  useEffect(() => {
    return () => {
      if (clearTimerRef.current) {
        window.clearTimeout(clearTimerRef.current);
      }
    };
  }, []);

  if (!isCartOpen) return null;

  const isTailoredItem = (item: (typeof cart)[number]) =>
    item.item_type === 'tailored' || Boolean(item.tailor_details);

  const isFabricOnlyItem = (item: (typeof cart)[number]) =>
    !isTailoredItem(item) &&
    (item.item_type === 'fabric' || item.category === 'fabric' || Boolean(item.fabric_details));

  const isAccessoryItem = (item: (typeof cart)[number]) =>
    !isTailoredItem(item) && !isFabricOnlyItem(item) && item.department === 'accessories';

  const tailoredCount = cart
    .filter((i) => isTailoredItem(i))
    .reduce((sum, i) => sum + i.quantity, 0);
  const fabricCount = cart
    .filter((i) => isFabricOnlyItem(i))
    .reduce((sum, i) => sum + i.quantity, 0);
  const accessoryCount = cart
    .filter((i) => isAccessoryItem(i))
    .reduce((sum, i) => sum + i.quantity, 0);
  const readyMadeCount = cart
    .filter((i) => !isTailoredItem(i) && !isFabricOnlyItem(i) && !isAccessoryItem(i))
    .reduce((sum, i) => sum + i.quantity, 0);

  const toggleExpand = (id: string) => {
    setExpandedItems((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const handleQtyChange = (itemId: string, newQty: number) => {
    if (newQty < 1) return;
    setStockNotice(null);
    const res = updateQuantity(itemId, newQty);
    if (!res.success && res.message) {
      setStockNotice(res.message);
      setTimeout(() => setStockNotice(null), 3500);
    }
  };

  const handleEditTailoredItem = (item: (typeof cart)[number]) => {
    if (!item.tailor_details) return;
    setIsCartOpen(false);
    loadTailoredItemForEdit(item.id, item.tailor_details);
  };

  const handleClearClick = () => {
    if (!confirmClear) {
      setConfirmClear(true);
      if (clearTimerRef.current) window.clearTimeout(clearTimerRef.current);
      clearTimerRef.current = window.setTimeout(() => {
        setConfirmClear(false);
        clearTimerRef.current = null;
      }, 4000);
      return;
    }
    if (clearTimerRef.current) {
      window.clearTimeout(clearTimerRef.current);
      clearTimerRef.current = null;
    }
    setConfirmClear(false);
    clearCart();
    toast.success(t('Cart cleared', 'কার্ট খালি করা হয়েছে'));
  };

  const handleOpenReadyMadeProduct = (item: (typeof cart)[number]) => {
    if (!item.product_slug) return;
    setIsCartOpen(false);
    const basePath = item.department === 'accessories' ? '/accessories' : '/ready-made';
    navigate(`${basePath}/${item.product_slug}`);
  };

  const cartSubtotal = subtotal + customizationSubtotal;
  const formatPrice = (amount: number) => formatBDT(amount, { useBanglaNumerals: lang === 'bn' });
  const fmtNum = (val: number | string) => (lang === 'bn' ? toBengaliNumerals(val) : String(val));

  const formatMeasurementKey = (key: string) =>
    key
      .replace(/_/g, ' ')
      .replace(/\b\w/g, (ch) => ch.toUpperCase());

  const getMeasurementLabel = (method?: string, preset?: string) => {
    if (method === 'preset_size' || method === 'standard_size') {
      return preset ? `${t('Size', 'সাইজ')} ${preset.toUpperCase()}` : t('Standard Size', 'স্ট্যান্ডার্ড সাইজ');
    }
    if (method === 'reference_sample') {
      return t('Sample Pickup Fit', 'স্যাম্পল পোশাক মাপ');
    }
    if (method === 'home_technician') {
      return t('Master Home Visit', 'হোম মেজারমেন্ট');
    }
    return t('Custom Tape Fit', 'কাস্টম টেপ মাপ');
  };

  const headerCategoryParts: string[] = [];
  if (readyMadeCount > 0) {
    headerCategoryParts.push(`${fmtNum(readyMadeCount)} ${t('Ready-Made', 'রেডিমেড')}`);
  }
  if (accessoryCount > 0) {
    headerCategoryParts.push(`${fmtNum(accessoryCount)} ${t('Others', 'অন্যান্য')}`);
  }
  if (tailoredCount > 0) {
    headerCategoryParts.push(`${fmtNum(tailoredCount)} ${t('Tailoring', 'টেইলারিং')}`);
  }
  if (fabricCount > 0) {
    headerCategoryParts.push(`${fmtNum(fabricCount)} ${t('Fabric', 'কাপড়')}`);
  }

  return (
    <ViewportPortal onClose={() => setIsCartOpen(false)}>
      <div className="fixed inset-0 z-[60] overflow-hidden overscroll-contain">
        {/* Backdrop */}
        <div
          className="absolute inset-0 modal-backdrop-dorji transition-opacity animate-fadeIn"
          onClick={() => setIsCartOpen(false)}
        />

        {/* Mobile: full-screen overlay; Desktop: right sliding drawer */}
        <div className="fixed inset-0 md:left-auto md:right-0 max-w-full flex">
          <div className="w-full md:w-screen md:max-w-md bg-[#FCFBF8] text-[#1E2530] shadow-2xl flex flex-col animate-slideLeft border-l border-[#C5CBD4]">
            {/* Compact Header */}
            <div className="px-4 py-3.5 sm:px-5 sm:py-4 border-b border-[#DCE0E6] flex items-center justify-between bg-[#EFECE6]">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-[#2C3A52] text-[#FCFBF8] flex items-center justify-center shadow-xs shrink-0">
                  <ShoppingBag className="w-4.5 h-4.5" />
                </div>
                <div className="min-w-0">
                  <h2 className="text-base font-bold text-[#1E2530] leading-tight">
                    {t('Shopping Cart', 'শপিং কার্ট')}
                  </h2>
                  <p className="text-xs text-[#434C5E] font-medium truncate tabular-nums">
                    {cart.length === 0
                      ? t('Empty cart', 'কার্ট খালি')
                      : headerCategoryParts.length > 1
                      ? headerCategoryParts.join(' · ')
                      : `${fmtNum(cartCount)} ${cartCount === 1 ? t('item', 'টি আইটেম') : t('items', 'টি আইটেম')} · ${
                          tailoredCount > 0
                            ? t('Custom Tailoring', 'কাস্টম টেইলারিং')
                            : fabricCount > 0
                            ? t('Store Fabric', 'স্টোর কাপড়')
                            : accessoryCount > 0
                            ? t('Others', 'অন্যান্য')
                            : t('Ready-Made Clothes', 'রেডিমেড পোশাক')
                        }`}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1 shrink-0">
                {cart.length > 0 && (
                  <button
                    type="button"
                    onClick={handleClearClick}
                    className={`min-h-[38px] text-xs font-semibold px-2.5 py-1.5 rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                      confirmClear
                        ? 'bg-[#991B1B] text-[#FCFBF8] hover:bg-red-800 shadow-xs'
                        : 'text-[#991B1B] hover:text-red-800 hover:bg-red-50'
                    }`}
                  >
                    {confirmClear ? t('Confirm Clear?', 'নিশ্চিত মুছুন?') : t('Clear', 'খালি করুন')}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setIsCartOpen(false)}
                  className="min-w-[44px] min-h-[44px] flex items-center justify-center text-[#434C5E] hover:text-[#1E2530] rounded-lg hover:bg-[#DCE0E6]/60 transition-colors cursor-pointer -mr-1"
                  aria-label={t('Close cart', 'কার্ট বন্ধ করুন')}
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Stock Notification Banner */}
            {stockNotice && (
              <div className="bg-[#FDF8EE] px-4 py-2.5 text-xs text-[#92400E] border-b border-[#E9D5A1] flex items-center gap-2 animate-fadeIn">
                <AlertCircle className="w-4 h-4 text-[#92400E] shrink-0" />
                <span>{stockNotice}</span>
              </div>
            )}

            {/* Quiet Pickup Notice when Own Fabric or Reference Sample is in Cart */}
            {cart.length > 0 && hasOwnFabricOrSampleInCart && (
              <div className="bg-[#F6F4EF] px-4 py-2 text-xs text-[#2C3A52] border-b border-[#DCE0E6] flex items-start gap-2">
                <Truck className="w-3.5 h-3.5 text-[#2C3A52] shrink-0 mt-0.5" />
                <p className="leading-snug">
                  {t(
                    'Home pickup date & time for your own fabric or sample garment will be scheduled once at checkout (Oxygen, Chattogram zone).',
                    'নিজস্ব কাপড় বা স্যাম্পল পোশাক পিকআপের তারিখ ও সময় চেকআউটে একবারই নির্ধারণ করতে পারবেন (অক্সিজেন, চট্টগ্রাম জোন)।'
                  )}
                </p>
              </div>
            )}

            {/* Cart Items List */}
            <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-3">
              {cart.length === 0 ? (
                <div className="h-full flex flex-col items-center justify-center text-center p-4 text-[#434C5E]">
                  <div className="w-16 h-16 rounded-2xl bg-[#EFECE6] border border-[#C5CBD4] text-[#2C3A52] flex items-center justify-center mb-4">
                    <ShoppingBag className="w-8 h-8" />
                  </div>
                  <h3 className="text-base font-bold text-[#1E2530] mb-1">
                    {t('Your cart is empty', 'আপনার কার্ট খালি রয়েছে')}
                  </h3>
                  <p className="text-sm text-[#434C5E] max-w-xs mb-6 leading-relaxed">
                    {t(
                      'Combine ready-made clothes, others, store-fabric stitching, and own-fabric tailoring together in one single order.',
                      'রেডিমেড পোশাক, অন্যান্য পণ্য, দোকানের কাপড়ে সেলাই এবং নিজস্ব কাপড় সেলাই—সব একসাথে একই অর্ডারে যুক্ত করুন।'
                    )}
                  </p>
                  <div className="flex flex-col gap-2 w-full max-w-xs">
                    <button
                      type="button"
                      onClick={() => {
                        setIsCartOpen(false);
                        navigate('/catalog');
                      }}
                      className="w-full min-h-[44px] px-4 py-2.5 bg-[#2C3A52] hover:bg-[#1F2A3D] text-[#FCFBF8] rounded-xl text-sm font-bold transition-colors shadow-xs flex items-center justify-center gap-2 cursor-pointer"
                    >
                      <Scissors className="w-4 h-4" />
                      <span>{t('Custom Tailoring (Own / Store Fabric)', 'কাস্টম টেইলারিং শুরু করুন')}</span>
                    </button>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setIsCartOpen(false);
                          navigate('/fabric-catalog');
                        }}
                        className="min-h-[44px] px-3 py-2 bg-[#EFECE6] hover:bg-[#E2DDD4] text-[#1E2530] border border-[#C5CBD4] rounded-xl text-sm font-bold transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <Layers className="w-3.5 h-3.5" />
                        <span>{t('Store Fabrics', 'স্টোর কাপড়')}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setIsCartOpen(false);
                          navigate('/ready-made');
                        }}
                        className="min-h-[44px] px-3 py-2 bg-[#EFECE6] hover:bg-[#E2DDD4] text-[#1E2530] border border-[#C5CBD4] rounded-xl text-sm font-bold transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <Shirt className="w-3.5 h-3.5" />
                        <span>{t('Ready-Made', 'রেডিমেড')}</span>
                      </button>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setIsCartOpen(false);
                        navigate('/accessories');
                      }}
                      className="w-full min-h-[44px] px-3 py-2 bg-[#EFECE6] hover:bg-[#E2DDD4] text-[#1E2530] border border-[#C5CBD4] rounded-xl text-sm font-bold transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Briefcase className="w-3.5 h-3.5" />
                      <span>{t('Browse Others', 'অন্যান্য দেখুন')}</span>
                    </button>
                  </div>
                </div>
              ) : (
                cart.map((item) => {
                  const isTailored = isTailoredItem(item);
                  const isFabricOnly = isFabricOnlyItem(item);
                  const isAccessory = isAccessoryItem(item);
                  const tailor = item.tailor_details;
                  const fabricDetails = item.fabric_details;
                  const isOwnFabric =
                    isTailored &&
                    (tailor?.fabricSource === 'customer_provided' || tailor?.fabricSource === 'customer_own');
                  const isExpanded = !!expandedItems[item.id];
                  const measurementEntries = tailor?.measurements
                    ? Object.entries(tailor.measurements).filter(
                        ([, val]) => val !== undefined && val !== null && Number(val) > 0
                      )
                    : [];
                  const hasTailorExpandableSpecs = Boolean(
                    isTailored &&
                      tailor &&
                      ((item.selected_options && item.selected_options.length > 0) ||
                        measurementEntries.length > 0 ||
                        (tailor.measurementMethod === 'reference_sample' && tailor.referenceClothDetails) ||
                        tailor.specialInstructions)
                  );
                  const isLinkableReadyMade = !isTailored && !isFabricOnly && Boolean(item.product_slug);
                  const itemDisplayName =
                    lang === 'bn' ? item.product_name_bn || item.product_name_en : item.product_name_en;
                  const fallbackThumb = isAccessory
                    ? '/images/accessories/wallet.jpg'
                    : isTailored
                    ? '/images/garments/panjabi-kurta.jpg'
                    : '/images/ready-made/panjabi-front.jpg';

                  return (
                    <div
                      key={item.id}
                      className="p-3.5 rounded-2xl border border-[#DCE0E6] bg-[#FFFFFF] hover:border-[#C5CBD4] transition-colors space-y-2.5 text-[#1E2530]"
                    >
                      {/* Top Row: Thumbnail + Core Item Details + Single Delete Button */}
                      <div className="flex gap-3">
                        {isLinkableReadyMade ? (
                          <button
                            type="button"
                            onClick={() => handleOpenReadyMadeProduct(item)}
                            className="shrink-0 rounded-xl overflow-hidden focus:outline-none focus-visible:ring-2 focus-visible:ring-[#2C3A52]/40 cursor-pointer self-start"
                            aria-label={t(`View ${item.product_name_en} details`, `${itemDisplayName} বিস্তারিত দেখুন`)}
                          >
                            <img
                              src={item.product_image}
                              alt={itemDisplayName}
                              className="w-16 h-20 object-cover rounded-xl border border-[#DCE0E6] bg-[#EFECE6] hover:opacity-90 transition-opacity"
                              referrerPolicy="no-referrer"
                              onError={(e) => {
                                (e.target as HTMLImageElement).src = fallbackThumb;
                              }}
                            />
                          </button>
                        ) : (
                          <img
                            src={item.product_image}
                            alt={itemDisplayName}
                            className="w-16 h-20 object-cover rounded-xl border border-[#DCE0E6] shrink-0 bg-[#EFECE6] self-start"
                            referrerPolicy="no-referrer"
                            onError={(e) => {
                              (e.target as HTMLImageElement).src = fallbackThumb;
                            }}
                          />
                        )}

                        <div className="flex-1 min-w-0">
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              {/* Quiet unboxed category kicker */}
                              <p className="text-xs font-semibold text-[#2C3A52] flex items-center gap-1">
                                {isTailored ? (
                                  <>
                                    <Scissors className="w-3 h-3 shrink-0" />
                                    <span className="truncate">
                                      {isOwnFabric
                                        ? t('Own Fabric Stitching', 'নিজস্ব কাপড়ে সেলাই')
                                        : t('Store Fabric Stitching', 'স্টোর কাপড়ে সেলাই')}
                                    </span>
                                  </>
                                ) : isFabricOnly ? (
                                  <>
                                    <Layers className="w-3 h-3 shrink-0" />
                                    <span>{t('Store Fabric', 'স্টোর কাপড়')}</span>
                                  </>
                                ) : isAccessory ? (
                                  <>
                                    <Briefcase className="w-3 h-3 shrink-0" />
                                    <span>{t('Others', 'অন্যান্য')}</span>
                                  </>
                                ) : (
                                  <>
                                    <Shirt className="w-3 h-3 shrink-0" />
                                    <span>{t('Ready-Made', 'রেডিমেড পোশাক')}</span>
                                  </>
                                )}
                              </p>

                              {/* Product Title */}
                              {isLinkableReadyMade ? (
                                <button
                                  type="button"
                                  onClick={() => handleOpenReadyMadeProduct(item)}
                                  className="text-left text-sm font-bold text-[#1E2530] hover:text-[#2C3A52] hover:underline underline-offset-2 leading-snug line-clamp-2 mt-0.5 cursor-pointer block max-w-full"
                                >
                                  {itemDisplayName}
                                </button>
                              ) : (
                                <h4 className="text-sm font-bold text-[#1E2530] leading-snug line-clamp-2 mt-0.5">
                                  {itemDisplayName}
                                </h4>
                              )}
                            </div>

                            {/* Single dedicated Remove button */}
                            <button
                              type="button"
                              onClick={() => removeFromCart(item.id)}
                              className="min-w-[36px] min-h-[36px] -mr-1.5 -mt-1 flex items-center justify-center text-[#64748B] hover:text-[#991B1B] hover:bg-red-50 rounded-lg transition-colors cursor-pointer shrink-0"
                              aria-label={t(
                                `Remove ${item.product_name_en} from cart`,
                                `কার্ট থেকে ${itemDisplayName} মুছে ফেলুন`
                              )}
                              title={t('Remove item', 'মুছে ফেলুন')}
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>

                          {/* Clean Key Specs Line by Item Type */}
                          {isTailored && tailor ? (
                            <div className="mt-1.5 space-y-1 text-xs text-[#434C5E]">
                              <p className="leading-snug">
                                {isOwnFabric ? (
                                  <>
                                    <span>{t('Home Pickup', 'হোম পিকআপ')}</span>
                                    <span aria-hidden="true"> · </span>
                                    <span className="font-medium text-[#1E2530]">
                                      {getMeasurementLabel(
                                        tailor.measurementMethod,
                                        tailor.selectedSizePreset || tailor.sizePreset
                                      )}
                                    </span>
                                  </>
                                ) : (
                                  (() => {
                                    const rawFabricLabel =
                                      lang === 'bn' && tailor.fabricNameBn
                                        ? tailor.fabricNameBn
                                        : tailor.fabricName || t('Store Fabric', 'স্টোর কাপড়');
                                    const cleanFabricLabel = rawFabricLabel
                                      .replace(/\s*\([^)]*(?:Gaz|গজ)[^)]*\)\s*$/i, '')
                                      .trim();
                                    return (
                                      <>
                                        <span className="font-medium text-[#1E2530]">{cleanFabricLabel}</span>
                                        <span aria-hidden="true"> · </span>
                                        <span className="font-mono tabular-nums">
                                          {fmtNum(tailor.lengthGaz || 2.5)} {t('Gaz', 'গজ')}
                                        </span>
                                        <span aria-hidden="true"> · </span>
                                        <span>
                                          {getMeasurementLabel(
                                            tailor.measurementMethod,
                                            tailor.selectedSizePreset || tailor.sizePreset
                                          )}
                                        </span>
                                      </>
                                    );
                                  })()
                                )}
                              </p>

                              {(tailor.needLiningAstra || tailor.stitchingSpecs?.hasMonogram) && (
                                <p className="text-xs text-[#2C3A52] font-medium tabular-nums">
                                  {[
                                    tailor.needLiningAstra
                                      ? `${t('Cotton Lining', 'কটন আস্তর')} (+${formatPrice(tailor.liningFee || 150)})`
                                      : null,
                                    tailor.stitchingSpecs?.hasMonogram
                                      ? `${t('Monogram', 'মনোগ্রাম')}${
                                          tailor.stitchingSpecs.monogramText
                                            ? `: ${tailor.stitchingSpecs.monogramText}`
                                            : ''
                                        } (+${formatPrice(80)})`
                                      : null
                                  ]
                                    .filter(Boolean)
                                    .join(' · ')}
                                </p>
                              )}
                            </div>
                          ) : isFabricOnly ? (
                            <div className="mt-1.5 space-y-0.5 text-xs text-[#434C5E]">
                              <p className="leading-snug flex items-center flex-wrap gap-x-1.5 gap-y-0.5">
                                {fabricDetails?.yards ? (
                                  <span className="font-semibold text-[#1E2530] font-mono tabular-nums">
                                    {fmtNum(fabricDetails.yards)} {t('Gaz', 'গজ')}
                                  </span>
                                ) : item.selected_size ? (
                                  <span className="font-semibold text-[#1E2530]">{item.selected_size}</span>
                                ) : null}
                                {item.selected_color && (
                                  <>
                                    <span aria-hidden="true">·</span>
                                    <span className="inline-flex items-center gap-1">
                                      {item.selected_color_code && (
                                        <span
                                          className="w-2.5 h-2.5 rounded-full border border-black/15 shrink-0"
                                          style={{ backgroundColor: item.selected_color_code }}
                                        />
                                      )}
                                      <span>{item.selected_color}</span>
                                    </span>
                                  </>
                                )}
                                {fabricDetails?.materialComposition && (
                                  <>
                                    <span aria-hidden="true">·</span>
                                    <span>{fabricDetails.materialComposition}</span>
                                  </>
                                )}
                              </p>
                              {fabricDetails?.widthInches && (
                                <p className="text-xs text-[#434C5E] tabular-nums">
                                  {t('Width', 'প্রস্থ')}: {fmtNum(fabricDetails.widthInches)}"
                                  {fabricDetails.gsm ? ` · ${fmtNum(fabricDetails.gsm)} GSM` : ''}
                                </p>
                              )}
                            </div>
                          ) : (
                            <div className="mt-1.5 space-y-1 text-xs text-[#434C5E]">
                              <p className="flex items-center flex-wrap gap-x-1.5 gap-y-0.5">
                                <span>
                                  {isAccessory ? t('Option', 'অপশন') : t('Size', 'সাইজ')}:{' '}
                                  <strong className="text-[#1E2530]">
                                    {item.selected_size === 'Standard'
                                      ? t('Standard', 'স্ট্যান্ডার্ড')
                                      : item.selected_size}
                                  </strong>
                                </span>
                                {item.selected_color && (
                                  <>
                                    <span aria-hidden="true">·</span>
                                    <span className="inline-flex items-center gap-1">
                                      {item.selected_color_code && (
                                        <span
                                          className="w-2.5 h-2.5 rounded-full border border-black/15 shrink-0"
                                          style={{ backgroundColor: item.selected_color_code }}
                                        />
                                      )}
                                      <span>{item.selected_color}</span>
                                    </span>
                                  </>
                                )}
                              </p>
                              {item.selected_options && item.selected_options.length > 0 && (
                                <p className="text-xs text-[#434C5E] line-clamp-2">
                                  <span className="font-semibold text-[#1E2530]">{t('Custom:', 'কাস্টম:')}</span>{' '}
                                  {item.selected_options
                                    .map((opt) => (lang === 'bn' ? opt.label_bn || opt.label_en : opt.label_en))
                                    .join(' · ')}
                                </p>
                              )}
                            </div>
                          )}

                          {/* Tailored Item Actions: Edit & Expand Details */}
                          {isTailored && tailor && (
                            <div className="mt-2 flex items-center gap-3.5 pt-0.5">
                              <button
                                type="button"
                                onClick={() => handleEditTailoredItem(item)}
                                className="inline-flex items-center gap-1 text-xs font-bold text-[#2C3A52] hover:text-[#1E2530] underline underline-offset-2 cursor-pointer py-1"
                              >
                                <Pencil className="w-3 h-3" />
                                <span>{t('Edit design & size', 'ডিজাইন ও মাপ বদলান')}</span>
                              </button>
                              {hasTailorExpandableSpecs && (
                                <button
                                  type="button"
                                  onClick={() => toggleExpand(item.id)}
                                  className="inline-flex items-center gap-0.5 text-xs font-semibold text-[#434C5E] hover:text-[#1E2530] cursor-pointer py-1"
                                  aria-expanded={isExpanded}
                                >
                                  <span>{isExpanded ? t('Hide details', 'বিস্তারিত লুকান') : t('Details', 'বিস্তারিত')}</span>
                                  {isExpanded ? (
                                    <ChevronUp className="w-3.5 h-3.5" />
                                  ) : (
                                    <ChevronDown className="w-3.5 h-3.5" />
                                  )}
                                </button>
                              )}
                            </div>
                          )}
                        </div>
                      </div>

                      {/* Expandable Tailored Specs Panel */}
                      {isTailored && tailor && isExpanded && hasTailorExpandableSpecs && (
                        <div className="p-3 rounded-xl bg-[#F6F4EF] border border-[#DCE0E6] text-xs text-[#434C5E] space-y-1.5 leading-relaxed">
                          {item.selected_options && item.selected_options.length > 0 && (
                            <div>
                              <span className="font-bold text-[#1E2530]">{t('Style Choices:', 'স্টাইল পছন্দ:')} </span>
                              {item.selected_options
                                .map((opt) => (lang === 'bn' ? opt.label_bn || opt.label_en : opt.label_en))
                                .join(' · ')}
                            </div>
                          )}
                          {measurementEntries.length > 0 && (
                            <div>
                              <span className="font-bold text-[#1E2530]">{t('Measurements:', 'মাপসমূহ:')} </span>
                              <span className="font-mono tabular-nums">
                                {measurementEntries
                                  .slice(0, 8)
                                  .map(([k, v]) => `${formatMeasurementKey(k)}: ${fmtNum(v)}"`)
                                  .join(' · ')}
                              </span>
                            </div>
                          )}
                          {tailor.measurementMethod === 'reference_sample' && tailor.referenceClothDetails && (
                            <div>
                              <span className="font-bold text-[#1E2530]">{t('Sample Garment:', 'স্যাম্পল পোশাক:')} </span>
                              {tailor.referenceClothDetails.sampleItemName ||
                                t('Reference garment for pickup', 'পিকআপের জন্য স্যাম্পল পোশাক')}
                              {tailor.referenceClothDetails.fitAdjustment &&
                                ` (${tailor.referenceClothDetails.fitAdjustment})`}
                            </div>
                          )}
                          {tailor.specialInstructions && (
                            <div>
                              <span className="font-bold text-[#1E2530]">{t('Note:', 'নোট:')} </span>
                              {tailor.specialInstructions}
                            </div>
                          )}
                        </div>
                      )}

                      {/* Bottom Row: Quantity Stepper + Clear Price & Breakdown */}
                      <div className="flex items-center justify-between gap-3 pt-2.5 border-t border-[#EFECE6]">
                        <div className="flex items-center border border-[#C5CBD4] rounded-lg overflow-hidden bg-[#FCFBF8] shrink-0">
                          <button
                            type="button"
                            onClick={() => handleQtyChange(item.id, item.quantity - 1)}
                            disabled={item.quantity <= 1}
                            className="w-9 h-9 flex items-center justify-center text-[#1E2530] hover:bg-[#EFECE6] disabled:text-[#A0AEC0] disabled:hover:bg-transparent disabled:cursor-not-allowed transition-colors cursor-pointer"
                            aria-label={t('Decrease quantity', 'পরিমাণ কমান')}
                          >
                            <Minus className="w-3.5 h-3.5" />
                          </button>
                          <span className="px-2.5 text-xs font-mono font-bold text-[#1E2530] min-w-[30px] text-center tabular-nums">
                            {fmtNum(item.quantity)}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleQtyChange(item.id, item.quantity + 1)}
                            className="w-9 h-9 flex items-center justify-center text-[#1E2530] hover:bg-[#EFECE6] transition-colors cursor-pointer"
                            aria-label={t('Increase quantity', 'পরিমাণ বাড়ান')}
                          >
                            <Plus className="w-3.5 h-3.5" />
                          </button>
                        </div>

                        <div className="text-right min-w-0 font-mono tabular-nums">
                          <div className="text-sm font-extrabold text-[#1E2530]">
                            {formatPrice(item.total_price)}
                          </div>

                          {/* Clear per-unit breakdown for Tailored items */}
                          {isTailored &&
                            tailor &&
                            (() => {
                              const extrasPerUnit = (tailor.liningFee || 0) + (item.customization_total || 0);
                              const parts = [`${t('Stitching', 'সেলাই')} ${formatPrice(tailor.stitchingBasePrice)}`];
                              if (tailor.fabricCost > 0) {
                                parts.push(`${t('Fabric', 'কাপড়')} ${formatPrice(tailor.fabricCost)}`);
                              }
                              if (extrasPerUnit > 0) {
                                parts.push(`${t('Extras', 'অতিরিক্ত')} ${formatPrice(extrasPerUnit)}`);
                              }
                              if (parts.length <= 1 && item.quantity <= 1) return null;
                              return (
                                <div className="text-xs text-[#434C5E] leading-tight mt-0.5 font-sans">
                                  <span className="font-mono">{parts.join(' + ')}</span>
                                  {item.quantity > 1 ? ` ${t('/pc', '/পিস')}` : ''}
                                </div>
                              );
                            })()}

                          {/* Clear rate detail for Fabric-Only items */}
                          {isFabricOnly && fabricDetails?.pricePerYard && (
                            <div className="text-xs text-[#434C5E] leading-tight mt-0.5">
                              {formatPrice(fabricDetails.pricePerYard)}/{t('Gaz', 'গজ')}
                              {item.quantity > 1 ? ` × ${fmtNum(item.quantity)}` : ''}
                            </div>
                          )}

                          {/* Unit price math for multi-qty Ready-Made items */}
                          {!isTailored && !isFabricOnly && (item.quantity > 1 || item.customization_total > 0) && (
                            <div className="text-xs text-[#434C5E] leading-tight mt-0.5">
                              {item.quantity > 1
                                ? `${formatPrice(item.unit_price + item.customization_total)} × ${fmtNum(item.quantity)}`
                                : `+${formatPrice(item.customization_total)} ${t('custom', 'কাস্টম')}`}
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {/* Live Totals Footer: Subtotal, Delivery Charge & Total via Shared Rule */}
            {cart.length > 0 && (() => {
              const hasReadyMade = cart.some((item) => item.item_type !== 'tailored' && !item.tailor_details);
              const hasTailored = cart.some((item) => item.item_type === 'tailored' || Boolean(item.tailor_details));
              const cartNeedsPickup = cart.some((item) => {
                const td = item.tailor_details;
                if (!td) return false;
                const isOwnFab =
                  td.fabricSource === 'customer_provided' ||
                  td.fabricSource === 'customer_own' ||
                  (td as any).fabric_source === 'customer_provided';
                const isSample =
                  td.measurementMethod === 'reference_sample' &&
                  td.referenceClothDetails?.pickupMode !== 'photo_only' &&
                  !td.referenceClothDetails?.usePhotoAndDimensionsOnly;
                return Boolean(isOwnFab || isSample);
              });
              const cartOrderType =
                hasReadyMade && hasTailored
                  ? 'mixed'
                  : cartNeedsPickup
                  ? 'tailoring_own_fabric'
                  : hasTailored
                  ? 'tailoring_shop_fabric'
                  : 'ready_made';

              const effectiveConfig = resolveEffectiveDeliveryConfig(shopSettings);
              const isPureOwnFabricCart = cartOrderType === 'tailoring_own_fabric';
              const totalsSummary = calculateCartTotalsSummary({
                itemsSubtotal: cartSubtotal,
                discount: couponDiscount,
                district: isPureOwnFabricCart ? 'Chattogram' : selectedDistrict || undefined,
                orderType: cartOrderType,
                needsTailoringPickup: cartNeedsPickup,
                isInsideLocalZone: isPureOwnFabricCart ? true : undefined,
                settings: shopSettings,
              });
              const selectedDistrictObj = selectedDistrict
                ? BANGLADESH_64_DISTRICTS.find(
                    (d) => d.nameEn.toLowerCase() === selectedDistrict.toLowerCase()
                  )
                : null;
              const selectedDistrictLabel = selectedDistrictObj
                ? lang === 'bn'
                  ? selectedDistrictObj.nameBn
                  : selectedDistrictObj.nameEn
                : selectedDistrict;
              const deliveryRangeText = formatDeliveryFeeRangePreview(lang, effectiveConfig);

              return (
                <div className="p-4 sm:p-5 pb-[max(1rem,env(safe-area-inset-bottom))] border-t border-[#DCE0E6] bg-[#F6F4EF] space-y-3">
                  {/* Live Free-Delivery Progress / Unlocked Note (hidden when freeDeliveryAbove is null unless pure own-fabric is free) */}
                  {(totalsSummary.freeDeliveryThreshold !== null ||
                    (isPureOwnFabricCart && totalsSummary.isFreeDelivery)) && (
                    <div
                      className={`flex items-center gap-2 px-3 py-2 rounded-xl border text-xs font-semibold tabular-nums ${
                        totalsSummary.isFreeDelivery
                          ? 'bg-[#EDF7F0] border-[#B8E1C6] text-[#166534]'
                          : 'bg-[#FCFBF8] border-[#DCE0E6] text-[#434C5E]'
                      }`}
                    >
                      <Truck
                        className={`w-3.5 h-3.5 shrink-0 ${
                          totalsSummary.isFreeDelivery ? 'text-[#166534]' : 'text-[#2C3A52]'
                        }`}
                      />
                      <span className="leading-snug">
                        {isPureOwnFabricCart && totalsSummary.isFreeDelivery
                          ? t(
                              'Own-fabric 3 km local zone: FREE pickup & delivery (৳0)',
                              'নিজস্ব কাপড়ে ৩ কি.মি. লোকাল জোন: পিকআপ ও ডেলিভারি সম্পূর্ণ ফ্রি (৳০)'
                            )
                          : totalsSummary.isFreeDelivery
                          ? tr(lang, 'cart.freeDeliveryUnlocked')
                          : t(
                              `Add ${formatPrice(totalsSummary.remainingForFreeDelivery ?? 0)} more for FREE delivery`,
                              `ফ্রি ডেলিভারির জন্য আরও ${formatPrice(totalsSummary.remainingForFreeDelivery ?? 0)} যোগ করুন`
                            )}
                      </span>
                    </div>
                  )}

                  {/* Compact District Selector for exact delivery fee preview below free-delivery threshold */}
                  {!totalsSummary.isFreeDelivery && (
                    <div className="flex items-center justify-between gap-2.5 px-3 py-2 rounded-xl border border-[#DCE0E6] bg-[#FCFBF8]">
                      <label
                        htmlFor="cart-drawer-district-select"
                        className="flex items-center gap-1.5 text-xs font-semibold text-[#434C5E] shrink-0"
                      >
                        <MapPin className="w-3.5 h-3.5 text-[#2C3A52] shrink-0" />
                        <span>{t('District', 'জেলা')}</span>
                      </label>
                      <select
                        id="cart-drawer-district-select"
                        aria-label={t('Select delivery district', 'ডেলিভারি জেলা নির্বাচন করুন')}
                        value={selectedDistrict}
                        onChange={(e) => {
                          const next = e.target.value;
                          setSelectedDistrict(next);
                          setStoredDeliveryDistrict(next);
                        }}
                        className="min-w-0 flex-1 max-w-[230px] text-xs font-semibold text-[#1E2530] bg-white border border-[#C5CBD4] rounded-lg px-2 py-1.5 focus:outline-none focus:ring-2 focus:ring-[#2C3A52]/20 cursor-pointer truncate"
                      >
                        <option value="">
                          {t('Select district…', 'জেলা নির্বাচন করুন…')}
                        </option>
                        {CART_ORDERED_DISTRICTS.map((d) => {
                          const feePreview = calculateDeliveryCharge({
                            district: d.nameEn,
                            subtotal: cartSubtotal,
                            orderType: cartOrderType,
                            needsTailoringPickup: cartNeedsPickup,
                            settings: shopSettings,
                          }).deliveryFee;
                          return (
                            <option key={d.id} value={d.nameEn}>
                              {lang === 'bn' ? d.nameBn : d.nameEn} ({formatPrice(feePreview)})
                            </option>
                          );
                        })}
                      </select>
                    </div>
                  )}

                  {/* Subtotal, Delivery Charge & Total Breakdown */}
                  <div className="space-y-1.5 text-sm tabular-nums">
                    <div className="flex items-baseline justify-between gap-3">
                      <span className="text-[#434C5E] font-medium">
                        {tr(lang, 'cart.subtotal')}
                      </span>
                      <span className="font-mono font-semibold text-[#1E2530]">
                        {formatPrice(customizationSubtotal > 0 ? subtotal : totalsSummary.subtotal)}
                      </span>
                    </div>

                    {customizationSubtotal > 0 && (
                      <div className="flex items-baseline justify-between gap-3 text-xs">
                        <span className="text-[#2C3A52] font-medium">
                          {t('Customization Upgrades', 'কাস্টমাইজেশন চার্জ')}
                        </span>
                        <span className="font-mono font-semibold text-[#2C3A52]">
                          +{formatPrice(customizationSubtotal)}
                        </span>
                      </div>
                    )}

                    <div className="flex items-baseline justify-between gap-3">
                      <span className="text-[#434C5E] font-medium shrink-0">
                        {tr(lang, 'cart.deliveryCharge')}
                        {!totalsSummary.isFreeDelivery && selectedDistrictLabel ? (
                          <span className="text-xs text-[#5C6677] font-normal ml-1">
                            ({selectedDistrictLabel})
                          </span>
                        ) : null}
                      </span>
                      {totalsSummary.isFreeDelivery ? (
                        <span className="font-mono font-bold text-[#166534]">
                          {tr(lang, 'cart.freeDelivery')}
                        </span>
                      ) : totalsSummary.calculatedAtCheckout ? (
                        <span className="text-xs font-semibold text-[#2C3A52] text-right leading-snug">
                          {deliveryRangeText}
                        </span>
                      ) : (
                        <span className="font-mono font-semibold text-[#1E2530]">
                          {formatPrice(totalsSummary.deliveryFee ?? 0)}
                        </span>
                      )}
                    </div>

                    {totalsSummary.discount > 0 && (
                      <div className="flex items-baseline justify-between gap-3 text-xs font-semibold text-[#166534]">
                        <span>
                          {t('Coupon Discount', 'কুপন ছাড়')}
                          {appliedCoupon?.code ? ` (${appliedCoupon.code})` : ''}
                        </span>
                        <span className="font-mono">-{formatPrice(totalsSummary.discount)}</span>
                      </div>
                    )}

                    <div className="pt-2 border-t border-[#DCE0E6] flex items-baseline justify-between gap-3">
                      <div className="flex items-baseline gap-1.5 min-w-0">
                        <span className="text-sm font-bold text-[#1E2530]">
                          {tr(lang, 'cart.total')}
                        </span>
                        {totalsSummary.calculatedAtCheckout && (
                          <span className="text-[11px] font-medium text-[#5C6677] truncate">
                            ({tr(lang, 'cart.exclDeliveryNote')})
                          </span>
                        )}
                      </div>
                      <span className="text-lg font-mono font-extrabold text-[#1E2530] shrink-0">
                        {formatPrice(totalsSummary.total)}
                      </span>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      setIsCartOpen(false);
                      setIsCheckoutOpen(true);
                    }}
                    className="w-full min-h-[48px] py-3 px-4 bg-[#2C3A52] hover:bg-[#1F2A3D] active:bg-[#172030] text-[#FCFBF8] rounded-xl text-sm font-bold shadow-sm transition-colors flex items-center justify-center gap-2 group cursor-pointer"
                  >
                    <span>{tr(lang, 'cart.proceedToCheckout')}</span>
                    <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
                  </button>
                </div>
              );
            })()}
          </div>
        </div>
      </div>
    </ViewportPortal>
  );
};
