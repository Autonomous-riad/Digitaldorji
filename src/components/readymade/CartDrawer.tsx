import React, { useEffect, useState, useRef } from 'react';
import { toast } from 'sonner';
import {
  X,
  Trash2,
  Plus,
  Minus,
  ShoppingBag,
  Tag,
  ArrowRight,
  Check,
  AlertCircle,
  Sparkles,
  Scissors,
  Layers,
  Shirt,
  Pencil,
  ChevronDown,
  ChevronUp,
  Truck
} from 'lucide-react';
import { useReadyMadeCart } from '../../context/ReadyMadeCartContext';
import { useTailor } from '../../context/TailorContext';
import { useRouter } from '../../context/RouterContext';
import { ViewportPortal } from '../common/ViewportPortal';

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
    appliedCoupon,
    couponDiscount,
    couponError,
    applyCoupon,
    removeCoupon,
    hasReadyMadeItems,
    hasTailoredItems,
    hasOwnFabricOrSampleInCart
  } = useReadyMadeCart();

  const { t, lang, shopSettings, loadTailoredItemForEdit } = useTailor();
  const { navigate } = useRouter();

  const [couponInput, setCouponInput] = useState('');
  const [isApplying, setIsApplying] = useState(false);
  const [stockNotice, setStockNotice] = useState<string | null>(null);
  const [expandedItems, setExpandedItems] = useState<Record<string, boolean>>({});
  const couponInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!isCartOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsCartOpen(false);
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isCartOpen, setIsCartOpen]);

  if (!isCartOpen) return null;

  const readyMadeCount = cart
    .filter((i) => i.item_type !== 'tailored' && !i.tailor_details)
    .reduce((sum, i) => sum + i.quantity, 0);
  const tailoredCount = cart
    .filter((i) => i.item_type === 'tailored' || !!i.tailor_details)
    .reduce((sum, i) => sum + i.quantity, 0);

  const toggleExpand = (id: string) => {
    setExpandedItems((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const handleApplyCoupon = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!couponInput.trim()) {
      couponInputRef.current?.focus();
      toast.error(t('Please enter a promo or coupon code first.', 'অনুগ্রহ করে প্রথমে একটি কুপন কোড লিখুন।'));
      return;
    }
    setIsApplying(true);
    await applyCoupon(couponInput);
    setIsApplying(false);
    setCouponInput('');
  };

  const handleQtyChange = (itemId: string, newQty: number) => {
    setStockNotice(null);
    const res = updateQuantity(itemId, newQty);
    if (!res.success && res.message) {
      setStockNotice(res.message);
      setTimeout(() => setStockNotice(null), 3500);
    }
  };

  const handleEditTailoredItem = (item: (typeof cart)[number]) => {
    if (!item.tailor_details) return;
    loadTailoredItemForEdit(item.id, item.tailor_details);
    setIsCartOpen(false);
    navigate('/order');
  };

  const rawTotal = subtotal + customizationSubtotal;
  const finalTotal = Math.max(0, rawTotal - couponDiscount);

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

  return (
    <ViewportPortal>
      <div className="fixed inset-0 z-40 overflow-hidden overscroll-contain">
        {/* Backdrop */}
        <div
          className="absolute inset-0 modal-backdrop-dorji transition-opacity animate-fadeIn"
          onClick={() => setIsCartOpen(false)}
        />

        {/* Mobile: full width above bottom nav; Desktop: right sliding drawer */}
        <div className="fixed inset-y-0 inset-x-0 md:left-auto md:right-0 max-w-full flex bottom-[56px] md:bottom-0 pb-1 md:pb-0">
          <div className="w-full md:w-screen md:max-w-md bg-[#FCFBF8] text-[#1E2530] shadow-2xl flex flex-col animate-slideLeft border-l border-[#C5CBD4]">
            {/* Header */}
            <div className="p-4 sm:p-5 border-b border-[#DCE0E6] flex items-center justify-between bg-[#EFECE6]">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-[#2C3A52] text-[#FCFBF8] flex items-center justify-center shadow-xs shrink-0">
                  <ShoppingBag className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <h2 className="text-base sm:text-lg font-bold text-[#1E2530] leading-tight">
                    {t('Shopping Cart', 'শপিং কার্ট')}
                  </h2>
                  <p className="text-xs text-[#434C5E] font-medium truncate tabular-nums">
                    {hasReadyMadeItems && hasTailoredItems ? (
                      <>
                        {readyMadeCount} {t('Ready-Made', 'রেডিমেড')} · {tailoredCount}{' '}
                        {t('Tailoring', 'টেইলারিং')}
                      </>
                    ) : (
                      <>
                        {cartCount} {cartCount === 1 ? t('item', 'টি আইটেম') : t('items', 'টি আইটেম')} ·{' '}
                        {hasTailoredItems
                          ? t('Custom Tailoring', 'কাস্টম টেইলারিং')
                          : t('Ready-Made Clothes', 'রেডিমেড পোশাক')}
                      </>
                    )}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                {cart.length > 0 && (
                  <button
                    type="button"
                    onClick={clearCart}
                    className="text-xs text-[#991B1B] hover:text-red-800 font-semibold px-2.5 py-1.5 rounded-lg hover:bg-red-50 transition-colors cursor-pointer"
                  >
                    {t('Clear', 'খালি করুন')}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setIsCartOpen(false)}
                  className="p-2 text-[#434C5E] hover:text-[#1E2530] rounded-lg hover:bg-[#DCE0E6]/60 transition-colors cursor-pointer"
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
              <div className="bg-[#F6F4EF] px-4 py-2.5 text-[11px] text-[#2C3A52] border-b border-[#DCE0E6] flex items-start gap-2">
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
            <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-3.5">
              {cart.length === 0 ? (
                <div className="h-full flex flex-col items-center justify-center text-center p-4 text-[#434C5E]">
                  <div className="w-16 h-16 rounded-2xl bg-[#EFECE6] border border-[#C5CBD4] text-[#2C3A52] flex items-center justify-center mb-4">
                    <ShoppingBag className="w-8 h-8" />
                  </div>
                  <h3 className="text-base font-bold text-[#1E2530] mb-1">
                    {t('Your cart is empty', 'আপনার কার্ট খালি রয়েছে')}
                  </h3>
                  <p className="text-xs text-[#434C5E] max-w-xs mb-6 leading-relaxed">
                    {t(
                      'Combine ready-made clothes, store-fabric stitching, and own-fabric tailoring together in one single order.',
                      'রেডিমেড পোশাক, দোকানের কাপড়ে সেলাই এবং নিজস্ব কাপড় সেলাই—সব একসাথে একই অর্ডারে যুক্ত করুন।'
                    )}
                  </p>
                  <div className="flex flex-col gap-2 w-full max-w-xs">
                    <button
                      type="button"
                      onClick={() => {
                        setIsCartOpen(false);
                        navigate('/catalog');
                      }}
                      className="w-full min-h-[44px] px-4 py-2.5 bg-[#2C3A52] hover:bg-[#1F2A3D] text-[#FCFBF8] rounded-xl text-xs font-bold transition-colors shadow-xs flex items-center justify-center gap-2 cursor-pointer"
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
                        className="min-h-[42px] px-3 py-2 bg-[#EFECE6] hover:bg-[#E2DDD4] text-[#1E2530] border border-[#C5CBD4] rounded-xl text-xs font-bold transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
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
                        className="min-h-[42px] px-3 py-2 bg-[#EFECE6] hover:bg-[#E2DDD4] text-[#1E2530] border border-[#C5CBD4] rounded-xl text-xs font-bold transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <Shirt className="w-3.5 h-3.5" />
                        <span>{t('Ready-Made', 'রেডিমেড')}</span>
                      </button>
                    </div>
                  </div>
                </div>
              ) : (
                cart.map((item) => {
                  const isTailored = item.item_type === 'tailored' || !!item.tailor_details;
                  const tailor = item.tailor_details;
                  const isOwnFabric = isTailored && tailor?.fabricSource === 'customer_provided';
                  const isExpanded = !!expandedItems[item.id];
                  const measurementEntries = tailor?.measurements
                    ? Object.entries(tailor.measurements).filter(
                        ([, val]) => val !== undefined && val !== null && Number(val) > 0
                      )
                    : [];

                  return (
                    <div
                      key={item.id}
                      className="p-3.5 rounded-2xl border border-[#DCE0E6] bg-[#FFFFFF] shadow-2xs hover:border-[#C5CBD4] transition-all space-y-3 text-[#1E2530]"
                    >
                      <div className="flex gap-3">
                        <img
                          src={item.product_image}
                          alt={item.product_name_en}
                          className="w-16 h-20 object-cover rounded-xl border border-[#DCE0E6] shrink-0 bg-[#EFECE6]"
                          referrerPolicy="no-referrer"
                          onError={(e) => {
                            (e.target as HTMLImageElement).src = isTailored
                              ? '/images/garments/panjabi-kurta.jpg'
                              : '/images/ready-made/panjabi-front.jpg';
                          }}
                        />

                        <div className="flex-1 min-w-0">
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              {/* Quiet typographic category label (zero pill clutter) */}
                              <p className="text-[11px] font-semibold text-[#2C3A52] tracking-wide flex items-center gap-1">
                                {isTailored ? (
                                  <>
                                    <Scissors className="w-3 h-3 shrink-0" />
                                    <span className="truncate">
                                      {isOwnFabric
                                        ? t('Own Fabric Stitching', 'নিজস্ব কাপড়ে সেলাই')
                                        : t('Store Fabric Stitching', 'স্টোর কাপড়ে সেলাই')}
                                    </span>
                                  </>
                                ) : (
                                  <>
                                    <Shirt className="w-3 h-3 shrink-0" />
                                    <span>{t('Ready-Made', 'রেডিমেড পোশাক')}</span>
                                  </>
                                )}
                              </p>
                              <h4 className="text-sm font-bold text-[#1E2530] leading-snug line-clamp-1 mt-0.5">
                                {lang === 'bn' ? item.product_name_bn || item.product_name_en : item.product_name_en}
                              </h4>
                            </div>

                            <button
                              type="button"
                              onClick={() => removeFromCart(item.id)}
                              className="text-[#64748B] hover:text-[#991B1B] hover:bg-red-50 p-1.5 rounded-lg transition-colors cursor-pointer shrink-0"
                              aria-label={t(
                                `Remove ${item.product_name_en} from cart`,
                                `কার্ট থেকে ${item.product_name_bn || item.product_name_en} মুছে ফেলুন`
                              )}
                              title={t('Remove item', 'মুছে ফেলুন')}
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>

                          {/* Quiet inline metadata line separated by middots */}
                          {isTailored && tailor ? (
                            <div className="mt-1 space-y-1 text-xs text-[#434C5E]">
                              <p className="leading-snug">
                                {isOwnFabric ? (
                                  <>
                                    {t('Home Pickup', 'হোম পিকআপ')} ·{' '}
                                    {getMeasurementLabel(tailor.measurementMethod, tailor.selectedSizePreset || tailor.sizePreset)}
                                  </>
                                ) : (
                                  <>
                                    {lang === 'bn' && tailor.fabricNameBn ? tailor.fabricNameBn : tailor.fabricName || t('Atelier Fabric', 'স্টোর কাপড়')}{' '}
                                    · <span className="tabular-nums">{tailor.lengthGaz || 2.5} {t('Gaz', 'গজ')}</span> ·{' '}
                                    {getMeasurementLabel(tailor.measurementMethod, tailor.selectedSizePreset || tailor.sizePreset)}
                                  </>
                                )}
                              </p>
                              {(tailor.needLiningAstra || tailor.stitchingSpecs?.hasMonogram) && (
                                <p className="text-[11px] text-[#2C3A52]">
                                  {[
                                    tailor.needLiningAstra ? t('Cotton Lining (+৳180)', 'কটন আস্তর (+৳১৮০)') : null,
                                    tailor.stitchingSpecs?.hasMonogram
                                      ? `${t('Monogram', 'মনোগ্রাম')}${tailor.stitchingSpecs.monogramText ? `: ${tailor.stitchingSpecs.monogramText}` : ''} (+৳80)`
                                      : null
                                  ]
                                    .filter(Boolean)
                                    .join(' · ')}
                                </p>
                              )}
                            </div>
                          ) : (
                            <p className="mt-1 text-xs text-[#434C5E] flex items-center flex-wrap gap-1.5">
                              <span>
                                {t('Size', 'সাইজ')}: <strong className="text-[#1E2530]">{item.selected_size}</strong>
                              </span>
                              {item.selected_color && (
                                <>
                                  <span>·</span>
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
                          )}

                          {/* Ready-made customization summary */}
                          {!isTailored && item.selected_options && item.selected_options.length > 0 && (
                            <p className="mt-1 text-[11px] text-[#434C5E] line-clamp-2">
                              <span className="font-semibold text-[#1E2530]">{t('Custom:', 'কাস্টম:')}</span>{' '}
                              {item.selected_options
                                .map((opt) => (lang === 'bn' ? opt.label_bn || opt.label_en : opt.label_en))
                                .join(' · ')}
                            </p>
                          )}

                          {/* Tailored Item Actions: Edit & Expand Details */}
                          {isTailored && tailor && (
                            <div className="mt-2 flex items-center gap-3 pt-1">
                              <button
                                type="button"
                                onClick={() => handleEditTailoredItem(item)}
                                className="inline-flex items-center gap-1 text-[11px] font-bold text-[#2C3A52] hover:text-[#1E2530] underline underline-offset-2 cursor-pointer py-0.5"
                              >
                                <Pencil className="w-3 h-3" />
                                <span>{t('Edit design & size', 'ডিজাইন ও মাপ বদলান')}</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => toggleExpand(item.id)}
                                className="inline-flex items-center gap-0.5 text-[11px] font-semibold text-[#434C5E] hover:text-[#1E2530] cursor-pointer py-0.5"
                              >
                                <span>{isExpanded ? t('Hide details', 'বিস্তারিত লুকান') : t('Details', 'বিস্তারিত')}</span>
                                {isExpanded ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                              </button>
                            </div>
                          )}
                        </div>
                      </div>

                      {/* Expandable Tailored Specs Panel */}
                      {isTailored && tailor && isExpanded && (
                        <div className="p-2.5 rounded-xl bg-[#F6F4EF] border border-[#DCE0E6] text-[11px] text-[#434C5E] space-y-1.5">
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
                              <span className="tabular-nums">
                                {measurementEntries
                                  .slice(0, 6)
                                  .map(([k, v]) => `${k}: ${v}"`)
                                  .join(' · ')}
                              </span>
                            </div>
                          )}
                          {tailor.measurementMethod === 'reference_sample' && tailor.referenceClothDetails && (
                            <div>
                              <span className="font-bold text-[#1E2530]">{t('Sample Garment:', 'স্যাম্পল পোশাক:')} </span>
                              {tailor.referenceClothDetails.sampleItemName || t('Reference garment for pickup', 'পিকআপের জন্য স্যাম্পল পোশাক')}
                              {tailor.referenceClothDetails.fitAdjustment && ` (${tailor.referenceClothDetails.fitAdjustment})`}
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

                      {/* Quantity and Price */}
                      <div className="flex items-center justify-between pt-2.5 border-t border-[#EFECE6]">
                        <div className="flex items-center border border-[#C5CBD4] rounded-lg overflow-hidden bg-[#FCFBF8]">
                          <button
                            type="button"
                            onClick={() => handleQtyChange(item.id, item.quantity - 1)}
                            className="w-8 h-8 flex items-center justify-center text-[#1E2530] hover:bg-[#EFECE6] transition-colors cursor-pointer"
                            aria-label={
                              item.quantity === 1
                                ? t(`Remove ${item.product_name_en} from cart`, `কার্ট থেকে মুছে ফেলুন`)
                                : t('Decrease quantity', 'পরিমাণ কমান')
                            }
                          >
                            {item.quantity === 1 ? (
                              <Trash2 className="w-3.5 h-3.5 text-[#991B1B]" />
                            ) : (
                              <Minus className="w-3.5 h-3.5" />
                            )}
                          </button>
                          <span className="px-2.5 text-xs font-bold text-[#1E2530] min-w-[28px] text-center tabular-nums">
                            {item.quantity}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleQtyChange(item.id, item.quantity + 1)}
                            className="w-8 h-8 flex items-center justify-center text-[#1E2530] hover:bg-[#EFECE6] transition-colors cursor-pointer"
                            aria-label={t('Increase quantity', 'পরিমাণ বাড়ান')}
                          >
                            <Plus className="w-3.5 h-3.5" />
                          </button>
                        </div>

                        <div className="text-right tabular-nums">
                          <div className="text-sm font-extrabold text-[#1E2530]">
                            ৳{item.total_price.toLocaleString()}
                          </div>
                          {isTailored && tailor && tailor.fabricCost > 0 && (
                            <div className="text-[10px] text-[#434C5E]">
                              {t('Stitching', 'সেলাই')} ৳{tailor.stitchingBasePrice.toLocaleString()} + {t('Fabric', 'কাপড়')} ৳
                              {tailor.fabricCost.toLocaleString()}
                            </div>
                          )}
                          {!isTailored && item.customization_total > 0 && (
                            <div className="text-[10px] text-[#2C3A52] font-medium">
                              +৳{item.customization_total.toLocaleString()} {t('custom/unit', 'কাস্টম/পিস')}
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {/* Footer & Order Summary */}
            {cart.length > 0 && (
              <div className="p-4 sm:p-5 border-t border-[#DCE0E6] bg-[#F6F4EF] space-y-3">
                {/* Coupon Form */}
                <div className="space-y-1.5">
                  {appliedCoupon ? (
                    <div className="flex items-center justify-between bg-[#EDF7F0] border border-[#B8E1C6] px-3 py-2 rounded-xl text-xs text-[#166534]">
                      <div className="flex items-center gap-1.5 font-bold">
                        <Check className="w-4 h-4 text-[#166534]" />
                        <span>{appliedCoupon.code}</span>
                        <span className="text-[11px] font-normal tabular-nums">
                          (
                          {appliedCoupon.discount_type === 'percentage'
                            ? `${appliedCoupon.discount_value}% off`
                            : `৳${appliedCoupon.discount_value} off`}
                          )
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={removeCoupon}
                        className="text-xs font-semibold text-[#991B1B] hover:underline cursor-pointer"
                      >
                        {t('Remove', 'মুছুন')}
                      </button>
                    </div>
                  ) : (
                    <form onSubmit={handleApplyCoupon} className="flex gap-2">
                      <div className="relative flex-1">
                        <Tag className="w-3.5 h-3.5 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" />
                        <input
                          ref={couponInputRef}
                          type="text"
                          value={couponInput}
                          onChange={(e) => setCouponInput(e.target.value.toUpperCase())}
                          placeholder={t('Promo / Coupon Code', 'কুপন কোড দিন')}
                          className="w-full h-10 pl-8 pr-3 text-xs rounded-xl border border-[#C5CBD4] bg-[#FCFBF8] text-[#1E2530] placeholder:text-[#64748B] focus:outline-none focus:ring-2 focus:ring-[#2C3A52]/20 font-mono"
                        />
                      </div>
                      <button
                        type="submit"
                        disabled={isApplying}
                        className="h-10 px-4 bg-[#2C3A52] hover:bg-[#1F2A3D] disabled:opacity-50 text-[#FCFBF8] rounded-xl text-xs font-bold transition-colors cursor-pointer"
                      >
                        {isApplying ? '...' : t('Apply', 'প্রয়োগ')}
                      </button>
                    </form>
                  )}
                  {couponError && <p className="text-[11px] text-[#991B1B] font-medium">{couponError}</p>}
                </div>

                {/* Cost Breakdown */}
                <div className="space-y-1.5 text-xs text-[#434C5E] pt-2 border-t border-[#DCE0E6] tabular-nums">
                  <div className="flex justify-between">
                    <span>{t('Items Subtotal', 'পণ্যের মূল্য')}</span>
                    <span className="font-semibold text-[#1E2530]">৳{subtotal.toLocaleString()}</span>
                  </div>

                  {customizationSubtotal > 0 && (
                    <div className="flex justify-between text-[#2C3A52] font-medium">
                      <span className="flex items-center gap-1">
                        <Sparkles className="w-3 h-3" />
                        <span>{t('Customization Upgrades', 'কাস্টমাইজেশন চার্জ')}</span>
                      </span>
                      <span>+৳{customizationSubtotal.toLocaleString()}</span>
                    </div>
                  )}

                  {couponDiscount > 0 && (
                    <div className="flex justify-between text-[#166534] font-semibold">
                      <span>{t('Coupon Discount', 'কুপন ছাড়')}</span>
                      <span>-৳{couponDiscount.toLocaleString()}</span>
                    </div>
                  )}

                  <div className="flex justify-between text-[11px] text-[#434C5E]">
                    <span>{t('Single Order Delivery Fee', 'একক ডেলিভারি চার্জ')}</span>
                    {(() => {
                      const itemsSubtotal = subtotal + customizationSubtotal;
                      const freeMin = shopSettings.freePickupMinAmount;
                      const minFee = Math.min(
                        shopSettings.localPickupFee ?? 60,
                        shopSettings.chattogramCityDeliveryFee ?? 80,
                        shopSettings.nationwideCourierFee ?? 120
                      );
                      const isFree =
                        shopSettings.standardPickupFee === 0 ||
                        (typeof freeMin === 'number' && freeMin >= 0 && itemsSubtotal >= freeMin) ||
                        minFee === 0;
                      return isFree ? (
                        <span className="font-bold text-[#166534]">{t('FREE standard (৳0)', 'ফ্রি স্ট্যান্ডার্ড (৳০)')}</span>
                      ) : (
                        <span>{t(`From ৳${minFee} at checkout`, `চেকআউটে ৳${minFee} থেকে`)}</span>
                      );
                    })()}
                  </div>

                  <div className="flex justify-between text-base font-extrabold text-[#1E2530] pt-2 border-t border-[#DCE0E6]">
                    <span>{t('Total (excl. delivery)', 'সর্বমোট (ডেলিভারি ছাড়া)')}</span>
                    <span className="font-serif-title text-lg">৳{finalTotal.toLocaleString()}</span>
                  </div>
                </div>

                {/* Checkout Trigger Button */}
                <button
                  type="button"
                  onClick={() => {
                    setIsCartOpen(false);
                    setIsCheckoutOpen(true);
                  }}
                  className="w-full min-h-[46px] py-3 px-4 bg-[#2C3A52] hover:bg-[#1F2A3D] active:bg-[#172030] text-[#FCFBF8] rounded-xl text-sm font-bold shadow-md transition-all flex items-center justify-center gap-2 group cursor-pointer"
                >
                  <span>{t('Proceed to Checkout', 'চেকআউটে এগিয়ে যান')}</span>
                  <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
                </button>

                <p className="text-center text-[11px] text-[#434C5E]">
                  {t(
                    'Single delivery fee · Cash on Delivery or 100% Online Payment',
                    'একক ডেলিভারি চার্জ · ক্যাশ অন ডেলিভারি অথবা ১০০% অনলাইন পেমেন্ট'
                  )}
                </p>
              </div>
            )}
          </div>
        </div>
      </div>
    </ViewportPortal>
  );
};
