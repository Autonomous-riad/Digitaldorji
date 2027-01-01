import React from 'react';
import {
  CheckCircle2,
  Package,
  MapPin,
  Phone,
  Printer,
  Copy,
  Check,
  ArrowRight,
  Truck,
  Calendar,
  Scissors,
  Shirt,
  Briefcase,
  MessageCircle
} from 'lucide-react';
import { ReadyMadeOrder } from '../../types/readyMade';
import { useTailor } from '../../context/TailorContext';
import { useRouter } from '../../context/RouterContext';
import { ViewportPortal } from '../common/ViewportPortal';
import { formatBDT } from '../../utils/currency';
import { matchBangladeshDistrictByName } from '../../utils/bangladeshGeoResolver';
import {
  resolveDeliveryPricing,
  resolveEstimatedDeliveryDays
} from '../../utils/geoDistance';
import { resolveShopContact } from '../../config/contactInfo';
import {
  buildTrackingUrl,
  formatEstimatedCalendarDateRange,
  resolveDeliveryDayWindow,
  storePendingTrackContext,
} from '../../utils/trackingNavigation';

interface OrderSuccessModalProps {
  order: ReadyMadeOrder | null;
  onClose: () => void;
}

export const OrderSuccessModal: React.FC<OrderSuccessModalProps> = ({ order, onClose }) => {
  const { t, lang, shopSettings } = useTailor();
  const { navigate } = useRouter();
  const shopContact = resolveShopContact(shopSettings, lang);
  const [copied, setCopied] = React.useState(false);
  const [copiedToken, setCopiedToken] = React.useState(false);

  if (!order) return null;

  const trackTokenValue = String((order as any).trackToken || (order as any).tracking_token || '').trim();

  const copyOrderNumber = () => {
    navigator.clipboard.writeText(order.order_number);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const copyTrackToken = () => {
    if (!trackTokenValue) return;
    navigator.clipboard.writeText(trackTokenValue);
    setCopiedToken(true);
    setTimeout(() => setCopiedToken(false), 2000);
  };

  const handlePrint = () => {
    window.print();
  };

  const hasReadyMade = order.items.some((i) => i.item_type !== 'tailored' && !i.tailor_details);
  const hasTailored = order.items.some((i) => i.item_type === 'tailored' || !!i.tailor_details);
  const hasAccessories = order.items.some(
    (i) => i.item_type !== 'tailored' && !i.tailor_details && i.department === 'accessories'
  );
  const hasClothes = order.items.some(
    (i) => i.item_type !== 'tailored' && !i.tailor_details && i.department !== 'accessories'
  );
  const isMixed = hasReadyMade && hasTailored;
  const continueShoppingPath = hasAccessories && !hasClothes ? '/accessories' : '/ready-made';
  const readyLabelEn =
    hasAccessories && hasClothes
      ? 'ready-made & others'
      : hasAccessories
      ? 'others'
      : 'ready-made clothes';
  const readyLabelBn =
    hasAccessories && hasClothes
      ? 'রেডিমেড ও অন্যান্য'
      : hasAccessories
      ? 'অন্যান্য'
      : 'রেডিমেড পোশাক';

  const matchedDistrict = matchBangladeshDistrictByName(order.district);
  const isChattogram =
    matchedDistrict?.id === 'chattogram' ||
    /chattogram|chittagong|চট্টগ্রাম/i.test(order.district || '');

  const orderDeliveryPricing = resolveDeliveryPricing({
    district: order.district,
    thana: order.thana,
    area: order.area,
    orderSubtotal: order.subtotal + order.customization_total,
    settings: shopSettings,
  });
  const orderTier =
    !isChattogram
      ? orderDeliveryPricing.tier
      : orderDeliveryPricing.tier === 'local_zone' ||
        (order.delivery_fee <= orderDeliveryPricing.localFee &&
          orderDeliveryPricing.localFee < orderDeliveryPricing.chattogramDistrictFee)
      ? 'local_zone'
      : 'chattogram_district';
  const deliveryEstimate = resolveEstimatedDeliveryDays({
    hasTailoredItems: hasTailored,
    isMixedOrder: isMixed,
    deliveryPreference: order.delivery_preference,
    tier: orderTier,
    stitchingDays: shopSettings?.standardDays,
  });

  const districtDisplay = matchedDistrict
    ? lang === 'bn'
      ? matchedDistrict.nameBn
      : matchedDistrict.nameEn
    : order.district;

  const matchedThana = order.thana
    ? matchedDistrict?.thanas.find(
        (th) =>
          th.id.toLowerCase() === order.thana!.trim().toLowerCase() ||
          th.nameEn.toLowerCase() === order.thana!.trim().toLowerCase() ||
          th.nameBn === order.thana!.trim()
      )
    : undefined;

  const thanaDisplay = matchedThana
    ? lang === 'bn'
      ? matchedThana.nameBn
      : matchedThana.nameEn
    : order.thana?.trim() || '';

  const addressLineParts: string[] = [];
  if (order.area?.trim()) addressLineParts.push(order.area.trim());
  if (
    thanaDisplay &&
    !addressLineParts.some((p) => p.toLowerCase() === thanaDisplay.toLowerCase()) &&
    (!matchedThana || !addressLineParts.some((p) => p.toLowerCase() === matchedThana.nameEn.toLowerCase()))
  ) {
    addressLineParts.push(thanaDisplay);
  }
  if (districtDisplay) addressLineParts.push(districtDisplay);

  const formatSlot = (slot?: string) => {
    if (slot === 'morning') return t('Morning (10AM – 1PM)', 'সকাল (১০টা – ১টা)');
    if (slot === 'afternoon') return t('Afternoon (2PM – 5PM)', 'দুপুর (২টা – ৫টা)');
    if (slot === 'evening') return t('Evening (6PM – 9PM)', 'সন্ধ্যা (৬টা – ৯টা)');
    return slot || '';
  };

  const formatPaymentMethod = (method?: string) => {
    switch (method) {
      case 'cod':
        return t('Cash on Delivery', 'ক্যাশ অন ডেলিভারি');
      case 'bkash':
        return t('bKash', 'বিকাশ');
      case 'nagad':
        return t('Nagad', 'নগদ');
      case 'card':
        return t('Card / Online', 'কার্ড / অনলাইন');
      default:
        return method ? method.toUpperCase() : t('Cash on Delivery', 'ক্যাশ অন ডেলিভারি');
    }
  };

  const formatPaymentStatus = (status?: string, method?: string) => {
    switch (status) {
      case 'paid':
      case 'cod_collected':
        return t('Paid', 'পরিশোধিত');
      case 'advance_paid':
        return t('Advance Paid', 'অ্যাডভান্স পরিশোধিত');
      case 'advance_verification_pending':
        return t('Advance Verification Pending', 'অগ্রিম যাচাই বাকি');
      case 'failed':
        return t('Payment Failed', 'পেমেন্ট ব্যর্থ');
      case 'refunded':
        return t('Refunded', 'রিফান্ড সম্পন্ন');
      case 'pending':
      default:
        return method === 'cod'
          ? t('Pay on Delivery', 'ডেলিভারিতে পরিশোধ')
          : t('Payment Pending', 'পেমেন্ট অপেক্ষমাণ');
    }
  };

  const orderStatusDisplay =
    order.payment_status === 'advance_verification_pending'
      ? t('Advance Verification Pending', 'অগ্রিম যাচাই বাকি')
      : String(order.order_status || '').toLowerCase() === 'cancelled'
      ? t('Cancelled', 'বাতিল')
      : t('Confirmed & Preparing', 'নিশ্চিত ও প্রস্তুতি চলছে');

  const dayWindow = resolveDeliveryDayWindow({
    district: order.district,
    isReadyMadeOnly: !hasTailored,
  });
  const estimatedCalendarDate = formatEstimatedCalendarDateRange({
    baseDate: order.created_at,
    minDays: dayWindow.minDays,
    maxDays: dayWindow.maxDays,
    lang,
  });

  const formatPrice = (amount: number) => formatBDT(amount, { useBanglaNumerals: lang === 'bn' });

  const hasAdvanceSplit =
    (order.payment_status === 'advance_paid' || order.advance_option === 'advance') &&
    Number(order.balance_due ?? 0) > 0;
  const advancePaidAmount =
    order.payment_status === 'advance_paid'
      ? Number(order.advance_paid ?? order.payable_amount ?? 0)
      : Number(order.payable_amount ?? order.advance_paid ?? 0);
  const remainingCodAmount = Number(order.balance_due ?? Math.max(0, order.total - advancePaidAmount));

  return (
    <ViewportPortal onClose={onClose}>
      <div
        className="fixed inset-0 z-[60] flex items-center justify-center p-3 sm:p-4 modal-backdrop-dorji overscroll-contain animate-fadeIn"
        onClick={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
      >
        <div
          className="bg-[#FCFBF8] text-[#1E2530] rounded-2xl max-w-xl w-full max-h-[92dvh] overflow-y-auto shadow-2xl border border-[#C5CBD4]"
          role="dialog"
          aria-modal="true"
        >
          {/* Header confirmation */}
          <div className="p-6 bg-gradient-to-b from-[#EDF7F0] to-[#FCFBF8] text-center border-b border-[#DCE0E6]">
            <div className="w-16 h-16 rounded-full bg-[#EDF7F0] text-[#166534] border border-[#B8E1C6] flex items-center justify-center mx-auto mb-3 shadow-inner">
              <CheckCircle2 className="w-9 h-9" />
            </div>
            <h3 className="text-xl sm:text-2xl font-bold text-[#1E2530] font-serif-title mb-1">
              {t('Order Confirmed!', 'অর্ডার সফলভাবে সম্পন্ন হয়েছে!')}
            </h3>
            <p className="text-sm text-[#434C5E] max-w-md mx-auto">
              {isMixed
                ? t(
                    `Thank you! Your ${readyLabelEn} and custom tailoring items are confirmed under one unified order.`,
                    `ধন্যবাদ! আপনার ${readyLabelBn} এবং কাস্টম টেইলারিং আইটেমগুলো একই অর্ডারে নিশ্চিত করা হয়েছে।`
                  )
                : t(
                    'Thank you for ordering with Digital Dorji. Your items are reserved and being prepared.',
                    'ডিজিটাল দরজিতে অর্ডার করার জন্য ধন্যবাদ। আপনার পণ্যগুলো বুকিং হয়েছে এবং প্রস্তুতি শুরু হয়েছে।'
                  )}
            </p>

            {/* Order Number */}
            <div className="mt-4 flex flex-col items-center gap-2">
              <div className="inline-flex items-center gap-2 px-3.5 py-2 bg-[#EFECE6] rounded-xl border border-[#C5CBD4] text-xs font-mono font-bold text-[#1E2530]">
                <span>{t('Order ID:', 'অর্ডার নম্বর:')}</span>
                <span className="text-[#2C3A52]">{order.order_number}</span>
                <button
                  type="button"
                  onClick={copyOrderNumber}
                  className="p-1.5 -m-0.5 hover:bg-[#DCE0E6] rounded text-[#434C5E] hover:text-[#1E2530] transition-colors cursor-pointer"
                  title={t('Copy Order Number', 'কপি করুন')}
                  aria-label={t('Copy Order Number', 'অর্ডার নম্বর কপি করুন')}
                >
                  {copied ? <Check className="w-3.5 h-3.5 text-[#166534]" /> : <Copy className="w-3.5 h-3.5" />}
                </button>
              </div>
              {trackTokenValue && (
                <div className="inline-flex items-center gap-2 px-3 py-1.5 bg-white rounded-xl border border-[#DCE0E6] text-[11px] font-mono text-[#434C5E] max-w-full">
                  <span className="font-sans font-semibold text-[#1E2530] shrink-0">
                    {t('Tracking Token:', 'ট্র্যাকিং টোকেন:')}
                  </span>
                  <span className="truncate select-all text-[#2C3A52] font-bold">{trackTokenValue}</span>
                  <button
                    type="button"
                    onClick={copyTrackToken}
                    className="p-1 hover:bg-[#EFECE6] rounded text-[#434C5E] hover:text-[#1E2530] transition-colors cursor-pointer shrink-0"
                    title={t('Copy Tracking Token', 'ট্র্যাকিং টোকেন কপি করুন')}
                    aria-label={t('Copy Tracking Token', 'ট্র্যাকিং টোকেন কপি করুন')}
                  >
                    {copiedToken ? <Check className="w-3.5 h-3.5 text-[#166534]" /> : <Copy className="w-3.5 h-3.5" />}
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* Order Details Body */}
          <div className="p-5 sm:p-6 space-y-4 text-xs text-[#434C5E]">
            {/* Customer & Delivery Summary */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3.5 rounded-xl bg-[#F6F4EF] border border-[#DCE0E6]">
              <div>
                <p className="font-bold text-[#1E2530] mb-1 flex items-center gap-1.5">
                  <MapPin className="w-3.5 h-3.5 text-[#2C3A52]" />
                  <span>{t('Delivery Address', 'ডেলিভারি ঠিকানা')}</span>
                </p>
                <p className="font-semibold text-[#1E2530]">{order.customer_name}</p>
                <p className="text-[#434C5E] line-clamp-2">{order.delivery_address}</p>
                <p className="text-[#434C5E]">{addressLineParts.join(', ')}</p>
              </div>

              <div>
                <p className="font-bold text-[#1E2530] mb-1 flex items-center gap-1.5">
                  <Phone className="w-3.5 h-3.5 text-[#2C3A52]" />
                  <span>{t('Contact & Fulfillment', 'যোগাযোগ ও ডেলিভারি')}</span>
                </p>
                <p className="text-[#1E2530] font-mono tabular-nums">{order.customer_phone}</p>
                <p className="mt-1">
                  <span>{t('Order Status:', 'অর্ডার স্ট্যাটাস:')}</span>{' '}
                  <strong className="text-[#1E2530]">{orderStatusDisplay}</strong>
                </p>
                <p>
                  <span>{t('Payment:', 'পেমেন্ট:')}</span>{' '}
                  <strong className="text-[#1E2530]">{formatPaymentMethod(order.payment_method)}</strong> ·{' '}
                  <span className="font-medium text-[#2C3A52]">
                    {formatPaymentStatus(order.payment_status, order.payment_method)}
                  </span>
                </p>
                <p>
                  <span>{t('Est. Delivery Date:', 'সম্ভাব্য ডেলিভারি তারিখ:')}</span>{' '}
                  <span className="font-semibold text-[#2C3A52]">
                    {estimatedCalendarDate} ({t(deliveryEstimate.labelEn, deliveryEstimate.labelBn)})
                  </span>
                </p>
                {isMixed && order.delivery_preference === 'split' && (
                  <p>
                    <span>{t('Dispatch:', 'ডিসপ্যাচ:')}</span>{' '}
                    <span className="font-semibold text-[#2C3A52]">
                      {hasAccessories && !hasClothes
                        ? t('Others First', 'অন্যান্য আগে')
                        : hasAccessories
                        ? t('Ready Items First', 'রেডিমেড ও অন্যান্য আগে')
                        : t('Ready-Made First', 'রেডিমেড আগে')}
                    </span>
                  </p>
                )}
              </div>
            </div>

            {order.notes && order.notes.trim() && (
              <div className="p-3.5 rounded-xl bg-[#F6F4EF] border border-[#DCE0E6] space-y-1">
                <p className="font-bold text-[#1E2530]">
                  {t('Order Note / Instructions', 'অর্ডার নোট / নির্দেশনা')}
                </p>
                <p className="text-[#434C5E] whitespace-pre-line leading-relaxed">{order.notes.trim()}</p>
              </div>
            )}

            {/* Pickup Schedule Summary (if present) */}
            {order.pickup_schedule && (
              <div className="p-3.5 rounded-xl bg-[#EFECE6]/70 border border-[#C5CBD4] space-y-1">
                <p className="font-bold text-[#1E2530] flex items-center gap-1.5">
                  <Calendar className="w-3.5 h-3.5 text-[#2C3A52]" />
                  <span>{t('Own Fabric / Sample Home Pickup Scheduled', 'নিজস্ব কাপড় / স্যাম্পল হোম পিকআপ নির্ধারিত')}</span>
                </p>
                <p className="text-[#434C5E] tabular-nums">
                  {order.pickup_schedule.pickupDate} · {formatSlot(order.pickup_schedule.pickupSlot)}
                </p>
                {order.pickup_schedule.pickupAddress && (
                  <p className="text-xs text-[#434C5E]">
                    {t('Pickup from:', 'পিকআপ ঠিকানা:')} {order.pickup_schedule.pickupAddress}
                    {order.pickup_schedule.pickupArea ? `, ${order.pickup_schedule.pickupArea}` : ''}
                  </p>
                )}
              </div>
            )}

            {/* Itemized list */}
            <div className="space-y-2">
              <p className="font-bold text-[#1E2530] flex items-center gap-1.5">
                <Package className="w-3.5 h-3.5 text-[#2C3A52]" />
                <span>{t('Ordered Items', 'অর্ডারের আইটেমসমূহ')}</span>
              </p>
              <div className="divide-y divide-[#EFECE6] border border-[#DCE0E6] rounded-xl overflow-hidden">
                {order.items.map((item, idx) => {
                  const isTailored = item.item_type === 'tailored' || !!item.tailor_details;
                  const isAccessory = !isTailored && item.department === 'accessories';
                  const isOwnFabric = isTailored && item.tailor_details?.fabricSource === 'customer_provided';
                  const displaySize =
                    item.selected_size === 'Standard' ? t('Standard', 'স্ট্যান্ডার্ড') : item.selected_size;
                  return (
                    <div key={idx} className="p-3 bg-white flex items-center justify-between gap-3">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <img
                          src={item.product_image}
                          alt={item.product_name_en}
                          className="w-10 h-12 object-cover rounded-lg bg-[#EFECE6] shrink-0 border border-[#DCE0E6]"
                          referrerPolicy="no-referrer"
                          onError={(e) => {
                            (e.target as HTMLImageElement).src = isAccessory
                              ? '/images/accessories/wallet.jpg'
                              : '/images/ready-made/panjabi-front.jpg';
                          }}
                        />
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-[#2C3A52] flex items-center gap-1">
                            {isTailored ? (
                              <>
                                <Scissors className="w-2.5 h-2.5" />
                                <span>
                                  {isOwnFabric
                                    ? t('Own Fabric Stitching', 'নিজস্ব কাপড়ে সেলাই')
                                    : t('Store Fabric Stitching', 'স্টোর কাপড়ে সেলাই')}
                                </span>
                              </>
                            ) : isAccessory ? (
                              <>
                                <Briefcase className="w-2.5 h-2.5" />
                                <span>{t('Others', 'অন্যান্য')}</span>
                              </>
                            ) : (
                              <>
                                <Shirt className="w-2.5 h-2.5" />
                                <span>{t('Ready-Made', 'রেডিমেড পোশাক')}</span>
                              </>
                            )}
                          </p>
                          <p className="text-sm font-bold text-[#1E2530] truncate">
                            {lang === 'bn' ? item.product_name_bn || item.product_name_en : item.product_name_en}
                          </p>
                          <p className="text-xs text-[#434C5E] tabular-nums">
                            {displaySize}
                            {item.selected_color ? ` · ${item.selected_color}` : ''} · {t('Qty:', 'পরিমাণ:')} {item.quantity}
                          </p>
                        </div>
                      </div>
                      <div className="text-right shrink-0 font-bold text-[#1E2530] text-sm font-mono tabular-nums">
                        {formatPrice(item.total_price)}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Cost Summary */}
            <div className="p-3.5 rounded-xl bg-[#F6F4EF] border border-[#DCE0E6] space-y-1.5 text-xs tabular-nums">
              <div className="flex justify-between text-[#434C5E]">
                <span>{t('Items Subtotal', 'পণ্যের মূল্য')}</span>
                <span className="font-mono">{formatPrice(order.subtotal)}</span>
              </div>
              {order.customization_total > 0 && (
                <div className="flex justify-between text-[#2C3A52]">
                  <span>{t('Customization Upgrades', 'কাস্টমাইজেশন চার্জ')}</span>
                  <span className="font-mono">+{formatPrice(order.customization_total)}</span>
                </div>
              )}
              <div className="flex justify-between text-[#434C5E]">
                <span>
                  {isMixed && order.delivery_preference === 'split'
                    ? hasAccessories && !hasClothes
                      ? t('Delivery Fee (Others First)', 'ডেলিভারি ফি (অন্যান্য আগে)')
                      : hasAccessories
                      ? t('Delivery Fee (Ready Items First)', 'ডেলিভারি ফি (রেডিমেড ও অন্যান্য আগে)')
                      : t('Delivery Fee (Ready-Made First)', 'ডেলিভারি ফি (রেডিমেড আগে)')
                    : t('Single Delivery Fee', 'একক ডেলিভারি ফি')}
                </span>
                <span className="font-mono">
                  {order.delivery_fee === 0 ? t('FREE (৳0)', 'ফ্রি (৳০)') : formatPrice(order.delivery_fee)}
                </span>
              </div>
              {order.discount > 0 && (
                <div className="flex justify-between text-[#166534] font-semibold">
                  <span>
                    {t('Discount', 'ছাড়')} {order.coupon_code ? `(${order.coupon_code})` : ''}
                  </span>
                  <span className="font-mono">-{formatPrice(order.discount)}</span>
                </div>
              )}
              <div className="flex justify-between text-sm font-extrabold text-[#1E2530] pt-2 border-t border-[#DCE0E6]">
                <span>{t('Grand Total', 'সর্বমোট বিল')}</span>
                <span className="text-base font-mono font-bold">{formatPrice(order.total)}</span>
              </div>

              {hasAdvanceSplit && (
                <div className="pt-2 mt-1 border-t border-dashed border-[#C5CBD4] space-y-1 text-xs">
                  <div className="flex justify-between text-[#166534] font-semibold">
                    <span>
                      {order.payment_status === 'advance_paid'
                        ? t('Advance Paid Online', 'অনলাইনে অ্যাডভান্স পরিশোধিত')
                        : t('Advance Due Online', 'অনলাইনে অ্যাডভান্স প্রদেয়')}
                    </span>
                    <span className="font-mono tabular-nums">{formatPrice(advancePaidAmount)}</span>
                  </div>
                  <div className="flex justify-between text-[#2C3A52] font-semibold">
                    <span>{t('Remaining Cash on Delivery', 'ডেলিভারিতে বাকি প্রদেয় (COD)')}</span>
                    <span className="font-mono tabular-nums">{formatPrice(remainingCodAmount)}</span>
                  </div>
                </div>
              )}
            </div>

            {/* Support Contact Line */}
            <div className="bg-[#FCFBF8] rounded-xl border border-[#DCE0E6] px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-[#434C5E]">
              <span>{t('Need help with this order?', 'অর্ডার নিয়ে সহায়তা প্রয়োজন?')}</span>
              <div className="flex flex-wrap items-center gap-3 font-mono tabular-nums">
                {shopContact.phoneTelHref && (
                  <a
                    href={shopContact.phoneTelHref}
                    className="inline-flex items-center gap-1 font-semibold text-[#2C3A52] hover:underline"
                  >
                    <Phone className="w-3.5 h-3.5" />
                    <span>{shopContact.phoneDisplay}</span>
                  </a>
                )}
                {shopContact.whatsappHref && (
                  <a
                    href={shopContact.buildWhatsappLink(
                      `Hello ${shopContact.shopName}, I have a question about order #${order.order_number}.`
                    )}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 font-semibold text-emerald-700 hover:underline"
                  >
                    <MessageCircle className="w-3.5 h-3.5" />
                    <span>{t('WhatsApp', 'হোয়াটসঅ্যাপ')}</span>
                  </a>
                )}
              </div>
            </div>
          </div>

          {/* Footer actions */}
          <div className="p-4 sm:p-5 bg-[#EFECE6] border-t border-[#DCE0E6] flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
            <button
              type="button"
              onClick={handlePrint}
              className="min-h-[44px] flex items-center justify-center gap-1.5 px-3.5 py-2.5 text-sm font-semibold text-[#1E2530] hover:bg-[#DCE0E6]/60 rounded-xl transition-colors cursor-pointer"
            >
              <Printer className="w-4 h-4" />
              <span>{t('Print Receipt', 'রিসিট প্রিন্ট')}</span>
            </button>

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  const trackToken = (order as any).trackToken || undefined;
                  storePendingTrackContext({
                    orderId: order.order_number,
                    phone: order.customer_phone,
                    trackToken,
                  });
                  onClose();
                  navigate(buildTrackingUrl(order.order_number, trackToken));
                }}
                className="min-h-[44px] flex items-center justify-center gap-1.5 px-4 py-2.5 bg-[#2C3A52] hover:bg-[#1F2A3D] text-[#FCFBF8] rounded-xl text-sm font-bold transition-colors shadow-2xs cursor-pointer"
              >
                <Truck className="w-3.5 h-3.5" />
                <span>{t('Live Tracking', 'লাইভ ট্র্যাকিং')}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  onClose();
                  navigate(continueShoppingPath);
                }}
                className="min-h-[44px] flex items-center justify-center gap-1 px-4 py-2.5 bg-[#FCFBF8] hover:bg-[#F6F4EF] text-[#1E2530] border border-[#C5CBD4] rounded-xl text-sm font-bold transition-colors cursor-pointer"
              >
                <span>{t('Continue Shopping', 'আরও দেখুন')}</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>
      </div>
    </ViewportPortal>
  );
};
