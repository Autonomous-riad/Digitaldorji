import React, { Suspense, useEffect, useState } from 'react';
import { useRouter } from '../../context/RouterContext';
import { useTailor } from '../../context/TailorContext';
import { useAuth } from '../../context/AuthContext';
import { formatBDT } from '../../utils/currency';
import { saveRecentGuestOrder } from '../../utils/guestOrders';
import { lazyNamed } from '../../utils/lazyWithRetry';
import { ordersApi } from '../../services/api';
import {
  buildTrackingUrl,
  formatEstimatedCalendarDateRange,
  resolveDeliveryDayWindow,
  storePendingTrackContext,
} from '../../utils/trackingNavigation';
import {
  CheckCircle2,
  Package,
  MapPin,
  Printer,
  ArrowRight,
  MessageSquare,
  Scissors,
  Truck,
  ShoppingBag,
  UserPlus,
} from 'lucide-react';

const CustomerAuthModal = lazyNamed(
  () => import('../customer/CustomerAuthModal'),
  'CustomerAuthModal'
);

interface OrderPaymentSuccessProps {
  orderNumber: string;
}

export const OrderPaymentSuccess: React.FC<OrderPaymentSuccessProps> = ({ orderNumber }) => {
  const { navigate } = useRouter();
  const { lang, t, orders, latestCreatedOrder, setActiveTrackingId, setActiveStep } = useTailor();
  const { isLoggedInCustomer } = useAuth();
  const isBn = lang === 'bn';
  const [authModalOpen, setAuthModalOpen] = useState(false);

  const query = typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : new URLSearchParams();
  const tranId = query.get('tran_id') || '';
  const queryAmount = query.get('amount');
  const queryTrackToken = query.get('track_token') || '';
  const queryAdvanceType = query.get('advance_type') || '';
  const queryBalanceDue = query.get('balance_due');
  const isCod = query.get('method') === 'cod';
  const isManualSubmitted = query.get('manual_submitted') === '1';

  const localOrder =
    latestCreatedOrder && (latestCreatedOrder.orderNumber === orderNumber || latestCreatedOrder.id === orderNumber)
      ? latestCreatedOrder
      : orders.find((o) => o.orderNumber === orderNumber || o.id === orderNumber);

  const [order, setOrder] = useState<any | null>(localOrder || null);

  useEffect(() => {
    // Strip any legacy ?phone= query param from the address bar immediately for privacy
    if (typeof window !== 'undefined' && window.location.search.includes('phone=')) {
      const cleaned = new URLSearchParams(window.location.search);
      cleaned.delete('phone');
      const nextUrl = `${window.location.pathname}${cleaned.toString() ? `?${cleaned.toString()}` : ''}`;
      window.history.replaceState(null, '', nextUrl);
    }

    // Launch celebratory confetti unless user prefers reduced motion
    if (typeof window === 'undefined' || !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      import('canvas-confetti')
        .then(({ default: confetti }) => {
          confetti({
            particleCount: 80,
            spread: 65,
            origin: { y: 0.6 },
          });
        })
        .catch(() => {});
    }

    // Fetch order details via POST /api/orders/track (never putting phone in URL)
    const resolvedPhone = localOrder?.customerPhone || localOrder?.pickupAddress?.phone || '';
    const resolvedToken = queryTrackToken || (localOrder as any)?.trackToken || '';
    if (orderNumber && orderNumber !== 'success' && (resolvedToken || resolvedPhone)) {
      ordersApi
        .trackOrder(orderNumber, resolvedPhone || undefined, resolvedToken || undefined)
        .then((data) => {
          if (data?.order) {
            setOrder(data.order);
          }
        })
        .catch((err) => console.warn('Could not load order tracking data:', err));
    }
  }, [orderNumber, queryTrackToken]);

  const displayOrderNum = order?.orderNumber || order?.order_number || orderNumber;
  const resolvedPaymentStatus = String(order?.paymentStatus || order?.payment_status || '').toLowerCase();
  const isAdvanceVerificationPending =
    isManualSubmitted || resolvedPaymentStatus === 'advance_verification_pending';
  const isAdvancePaid =
    !isCod &&
    !isAdvanceVerificationPending &&
    (resolvedPaymentStatus === 'advance_paid' || queryAdvanceType === 'advance');

  const rawGrandTotal = Number(order?.grandTotal ?? order?.total ?? 0) || 0;
  const paidAmount =
    isCod || isAdvanceVerificationPending
      ? 0
      : Number(
          order?.advancePaid ??
            order?.advance_paid ??
            (queryAmount ? Number(queryAmount) : rawGrandTotal)
        ) || 0;
  const balanceDue = isCod
    ? rawGrandTotal
    : isAdvanceVerificationPending
    ? rawGrandTotal
    : isAdvancePaid
    ? Math.max(
        0,
        Number(
          order?.balanceDue ??
            order?.balance_due ??
            (queryBalanceDue !== null && queryBalanceDue !== ''
              ? Number(queryBalanceDue)
              : Math.max(0, rawGrandTotal - paidAmount))
        ) || 0
      )
    : 0;
  const grandTotal = rawGrandTotal > 0 ? rawGrandTotal : paidAmount + balanceDue;
  const displayAmount = isCod ? grandTotal : isAdvanceVerificationPending ? Number(queryAmount || order?.payableAmount || grandTotal) : paidAmount;
  const formattedAmount = formatBDT(displayAmount, { useBanglaNumerals: isBn });
  const formattedGrandTotal = formatBDT(grandTotal, { useBanglaNumerals: isBn });
  const formattedBalanceDue = formatBDT(balanceDue, { useBanglaNumerals: isBn });

  const customerPhone =
    order?.customerPhone || order?.customer_phone || order?.pickupAddress?.phone || '';
  const customerName =
    order?.customerName || order?.customer_name || order?.pickupAddress?.fullName || '';

  useEffect(() => {
    if (!isLoggedInCustomer && displayOrderNum && displayOrderNum !== 'success' && customerPhone) {
      saveRecentGuestOrder({
        orderNumber: displayOrderNum,
        phone: customerPhone,
        garmentSummary: order?.garment?.nameEn || order?.items?.[0]?.product_name_en,
        total: grandTotal > 0 ? grandTotal : undefined,
      });
    }
  }, [isLoggedInCustomer, displayOrderNum, customerPhone, grandTotal, order]);

  const isReadyMadeOrder =
    Boolean(order?.order_number && !order?.garment) ||
    order?.orderType === 'ready_made' ||
    order?.currentStage === 'ready_made_confirmed';

  const isShopFabric =
    order?.fabricSource === 'shop_fabric' || order?.fabricDetails?.fabricSource === 'shop_fabric';

  const garmentName = isReadyMadeOrder
    ? t('Ready-Made / Storefront Order', 'রেডিমেড / শপ অর্ডার')
    : isBn
    ? order?.garment?.nameBn || order?.garment?.nameEn || 'কাস্টম টেইলারিং পোশাক'
    : order?.garment?.nameEn || 'Custom Tailored Garment';

  const hasSeparateDelivery =
    order?.deliverySameAsPickup === false && Boolean(order?.deliveryAddress?.streetAddress || order?.deliveryAddress?.area);

  const displayDeliveryAddress = hasSeparateDelivery
    ? [
        order.deliveryAddress.streetAddress,
        order.deliveryAddress.area,
        order.deliveryAddress.district || order.deliveryAddress.division,
      ]
        .filter(Boolean)
        .join(', ')
    : order?.pickupAddress
    ? [
        order.pickupAddress.streetAddress,
        order.pickupAddress.area,
        order.pickupAddress.district || order.pickupAddress.division,
      ]
        .filter(Boolean)
        .join(', ')
    : order?.delivery_address
    ? [order.delivery_address, order.area, order.district].filter(Boolean).join(', ')
    : t('Confirmed delivery address', 'নিশ্চিতকৃত ডেলিভারি ঠিকানা');

  const displayPickupAddress =
    hasSeparateDelivery && order?.pickupAddress
      ? [
          order.pickupAddress.streetAddress,
          order.pickupAddress.area,
          order.pickupAddress.district || order.pickupAddress.division,
        ]
          .filter(Boolean)
          .join(', ')
      : '';

  const displayTrxId =
    tranId ||
    order?.manualPaymentProof?.trxId ||
    order?.paymentTrxId ||
    order?.payment_trx_id ||
    (isCod ? t('Cash on Delivery', 'ক্যাশ অন ডেলিভারি') : t('Verified', 'যাচাইকৃত'));

  const deliveryDayWindow = resolveDeliveryDayWindow({
    division: order?.deliveryAddress?.division || order?.pickupAddress?.division,
    district: order?.deliveryAddress?.district || order?.pickupAddress?.district || order?.district,
    serviceTier: order?.serviceTier,
    isReadyMadeOnly: isReadyMadeOrder,
  });

  const estimatedCalendarDate = formatEstimatedCalendarDateRange({
    baseDate: order?.createdAt || order?.created_at,
    explicitDate: order?.estimatedDeliveryDate || order?.estimated_delivery_date,
    minDays: deliveryDayWindow.minDays,
    maxDays: deliveryDayWindow.maxDays,
    lang,
  });

  const orderStatusLabel = isAdvanceVerificationPending
    ? t('Advance Verification Pending', 'অগ্রিম পেমেন্ট যাচাই বাকি')
    : isReadyMadeOrder
    ? t('Order Confirmed', 'অর্ডার নিশ্চিত')
    : isShopFabric
    ? t('Order Confirmed · Fabric Allocated', 'অর্ডার নিশ্চিত · কাপড় বরাদ্দ')
    : t('Order Confirmed · Pickup Scheduled', 'অর্ডার নিশ্চিত · পিকআপ নির্ধারিত');

  const orderCustomerNote = String(order?.tailorNotes || order?.notes || '').trim();

  const handleTrack = () => {
    if (order?.id) {
      setActiveTrackingId(order.id);
    }
    const targetOrderNum = displayOrderNum && displayOrderNum !== 'success' ? displayOrderNum : '';
    const targetPhone =
      order?.customerPhone ||
      order?.customer_phone ||
      order?.pickupAddress?.phone ||
      '';
    const targetTrackToken = queryTrackToken || order?.trackToken || '';
    if (targetOrderNum) {
      storePendingTrackContext({
        orderId: targetOrderNum,
        phone: targetPhone || undefined,
        trackToken: targetTrackToken || undefined,
      });
      navigate(buildTrackingUrl(targetOrderNum, targetTrackToken || undefined));
      return;
    }
    navigate('/track-orders');
  };

  return (
    <div className="max-w-2xl mx-auto space-y-5 py-6 px-3.5 sm:px-4 pb-24 text-[#1E2530]">
      {/* Confirmation Summary Card */}
      <div className="bg-[#FCFBF8] rounded-2xl border border-[#DCE0E6] p-5 sm:p-7 text-center space-y-5 shadow-xs">
        <div className="w-14 h-14 bg-emerald-50 text-emerald-700 border border-emerald-200 rounded-2xl flex items-center justify-center mx-auto">
          <CheckCircle2 className="w-8 h-8" />
        </div>

        <div className="space-y-2">
          <p className="text-xs font-semibold uppercase tracking-wider text-emerald-700">
            {isAdvanceVerificationPending
              ? t('Manual Advance Submitted · Verification Pending', 'অগ্রিম পেমেন্ট জমা হয়েছে · যাচাই অপেক্ষমাণ')
              : isCod
              ? t('Cash on Delivery Confirmed', 'ক্যাশ অন ডেলিভারি অর্ডার নিশ্চিত')
              : isAdvancePaid
              ? t('Advance Payment Confirmed via SSLCommerz', 'এসএসএলকমার্জ অ্যাডভান্স পেমেন্ট সফল')
              : t('Payment Confirmed via SSLCommerz', 'এসএসএলকমার্জ পেমেন্ট সফল')}
          </p>

          <h1 className="text-xl sm:text-2xl font-bold font-serif-title text-[#1E2530]">
            {isAdvanceVerificationPending
              ? t('Order Received — Advance Verification Pending', 'অর্ডার গৃহীত — অগ্রিম যাচাই বাকি')
              : isReadyMadeOrder
              ? t('Thank You! Your Order is Confirmed', 'ধন্যবাদ! আপনার অর্ডারটি নিশ্চিত হয়েছে')
              : t('Thank You! Your Tailoring Order is Placed', 'ধন্যবাদ! আপনার টেইলারিং অর্ডার গৃহীত হয়েছে')}
          </h1>

          <p className="text-xs sm:text-sm text-[#434C5E] max-w-lg mx-auto leading-relaxed">
            {isAdvanceVerificationPending
              ? t(
                  'We received your bKash/Nagad transaction details. Our team will verify your advance payment shortly and start processing your order.',
                  'আমরা আপনার বিকাশ/নগদ ট্রানজেকশন তথ্য পেয়েছি। আমাদের টিম শিগগিরই অগ্রিম পেমেন্ট যাচাই করে অর্ডার প্রসেসিং শুরু করবে।'
                )
              : isReadyMadeOrder
              ? t(
                  'We have received your order and begun preparing your items for doorstep delivery.',
                  'আমরা আপনার অর্ডারটি পেয়েছি এবং দ্রুত ডেলিভারির জন্য প্রস্তুত করা শুরু করেছি।'
                )
              : isShopFabric
              ? t(
                  'Our Master Tailors have received your order and allocated your selected fabric for cutting.',
                  'আমাদের মাস্টার টেইলার আপনার অর্ডার পেয়েছেন এবং বাছাইকৃত কাপড় কাটিংয়ের জন্য বরাদ্দ করেছেন।'
                )
              : t(
                  'Our Master Tailors have received your order. A rider will be scheduled for doorstep fabric pickup.',
                  'আমাদের মাস্টার টেইলার আপনার অর্ডার পেয়েছেন। আপনার ঠিকানা থেকে কাপড় সংগ্রহের জন্য রাইডার নির্ধারণ করা হচ্ছে।'
                )}
          </p>
        </div>

        {/* Receipt Metadata Grid (includes explicit Order Status & Estimated Delivery Calendar Date) */}
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 text-left pt-4 border-t border-[#DCE0E6]">
          <div className="p-3 bg-[#F6F4EF] rounded-xl border border-[#DCE0E6]">
            <span className="text-xs text-[#5A6475] block font-medium">
              {t('Order Number', 'অর্ডার নম্বর')}
            </span>
            <span className="text-xs sm:text-sm font-bold font-mono tabular-nums text-[#1E2530] block mt-0.5 break-all">
              {displayOrderNum}
            </span>
          </div>

          <div className="p-3 bg-[#F6F4EF] rounded-xl border border-[#DCE0E6]">
            <span className="text-xs text-[#5A6475] block font-medium">
              {t('Order Status', 'অর্ডার স্ট্যাটাস')}
            </span>
            <span className="text-xs sm:text-sm font-bold text-[#2C3A52] block mt-0.5">
              {orderStatusLabel}
            </span>
          </div>

          <div className="p-3 bg-[#F6F4EF] rounded-xl border border-[#DCE0E6]">
            <span className="text-xs text-[#5A6475] block font-medium">
              {t('Est. Delivery Date', 'সম্ভাব্য ডেলিভারি তারিখ')}
            </span>
            <span className="text-xs sm:text-sm font-bold text-[#1E2530] block mt-0.5">
              {estimatedCalendarDate}
            </span>
          </div>

          <div className="p-3 bg-[#F6F4EF] rounded-xl border border-[#DCE0E6]">
            <span className="text-xs text-[#5A6475] block font-medium">
              {t('Payment Status', 'পেমেন্ট স্ট্যাটাস')}
            </span>
            <span className={`text-xs sm:text-sm font-bold block mt-0.5 ${isAdvanceVerificationPending ? 'text-amber-800' : 'text-emerald-700'}`}>
              {isAdvanceVerificationPending
                ? t('Advance Verification Pending', 'অগ্রিম যাচাই বাকি')
                : isCod
                ? t('Pay on Delivery', 'ডেলিভারিতে পরিশোধ')
                : isAdvancePaid
                ? t('Advance Paid (COD Due)', 'অ্যাডভান্স পরিশোধিত (বাকি COD)')
                : t('Fully Paid', 'সম্পূর্ণ পরিশোধিত')}
            </span>
          </div>

          <div className="p-3 bg-[#F6F4EF] rounded-xl border border-[#DCE0E6]">
            <span className="text-xs text-[#5A6475] block font-medium">
              {isCod
                ? t('Payable Amount', 'পরিশোধযোগ্য টাকা')
                : isAdvanceVerificationPending
                ? t('Submitted Advance', 'জমাকৃত অগ্রিম')
                : isAdvancePaid
                ? t('Advance Paid Online', 'অনলাইনে অ্যাডভান্স')
                : t('Amount Paid', 'পরিশোধিত টাকা')}
            </span>
            <span className="text-xs sm:text-sm font-bold font-mono tabular-nums text-[#2C3A52] block mt-0.5">
              {formattedAmount}
            </span>
          </div>

          <div className="p-3 bg-[#F6F4EF] rounded-xl border border-[#DCE0E6]">
            <span className="text-xs text-[#5A6475] block font-medium">
              {t('Transaction ID', 'ট্রানজেকশন আইডি')}
            </span>
            <span
              className="text-xs font-mono tabular-nums text-[#1E2530] truncate block font-semibold mt-0.5"
              title={displayTrxId}
            >
              {displayTrxId}
            </span>
          </div>
        </div>

        {/* Advance Payment Split Breakdown */}
        {isAdvancePaid && balanceDue > 0 && (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-left p-3.5 bg-[#EFECE6]/70 rounded-xl border border-[#C5CBD4]">
            <div>
              <span className="text-xs text-[#5A6475] block font-medium">
                {t('Total Order Bill', 'সর্বমোট অর্ডার বিল')}
              </span>
              <span className="text-sm font-bold font-mono tabular-nums text-[#1E2530] block mt-0.5">
                {formattedGrandTotal}
              </span>
            </div>
            <div>
              <span className="text-xs text-emerald-800 block font-medium">
                {t('Advance Paid Online', 'অনলাইনে অগ্রিম পরিশোধিত')}
              </span>
              <span className="text-sm font-bold font-mono tabular-nums text-emerald-700 block mt-0.5">
                {formattedAmount}
              </span>
            </div>
            <div>
              <span className="text-xs text-[#7A4704] block font-medium">
                {t('Remaining COD Due on Delivery', 'ডেলিভারিতে বাকি (COD)')}
              </span>
              <span className="text-sm font-bold font-mono tabular-nums text-[#7A4704] block mt-0.5">
                {formattedBalanceDue}
              </span>
            </div>
          </div>
        )}
      </div>

      {/* SMS Confirmation Preview */}
      {customerPhone && (
        <div className="bg-[#FCFBF8] border border-[#DCE0E6] rounded-2xl p-4 sm:p-5 flex items-start gap-3.5 shadow-xs">
          <div className="w-9 h-9 rounded-xl bg-[#2C3A52] text-[#FCFBF8] flex items-center justify-center shrink-0">
            <MessageSquare className="w-4 h-4" />
          </div>
          <div className="flex-1 min-w-0 space-y-1.5 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-semibold text-[#1E2530]">
                {t('SMS Confirmation Sent:', 'এসএমএস নিশ্চিতকরণ পাঠানো হয়েছে:')}{' '}
                <span className="font-mono tabular-nums text-[#2C3A52]">{customerPhone}</span>
              </span>
              <span className="text-xs font-semibold text-emerald-700">
                ✓ {t('Sent', 'পাঠানো হয়েছে')}
              </span>
            </div>
            <div className="p-2.5 bg-[#F6F4EF] rounded-xl border border-[#DCE0E6] text-xs text-[#434C5E] leading-relaxed">
              {isCod
                ? `অর্ডার কনফার্ম হয়েছে (ক্যাশ অন ডেলিভারি ${formattedAmount})। অর্ডার নং: ${displayOrderNum}। ডিজিটাল দর্জিতে আপনার অর্ডারটি প্রসেসিং শুরু হয়েছে।`
                : isAdvancePaid && balanceDue > 0
                ? `অ্যাডভান্স পেমেন্ট সফল হয়েছে (${formattedAmount} পরিশোধিত, ডেলিভারিতে বাকি ${formattedBalanceDue} COD)। অর্ডার নং: ${displayOrderNum}। ডিজিটাল দর্জিতে আপনার অর্ডারটি এখন প্রসেসিং শুরু হয়েছে।`
                : `পেমেন্ট সফল হয়েছে ${formattedAmount}। অর্ডার নং: ${displayOrderNum}। ডিজিটাল দর্জিতে আপনার অর্ডারটি এখন প্রসেসিং শুরু হয়েছে।`}
            </div>
          </div>
        </div>
      )}

      {/* Next Steps & Logistics Details */}
      <div className="bg-[#FCFBF8] rounded-2xl border border-[#DCE0E6] p-5 space-y-4 shadow-xs">
        <h2 className="text-base font-bold text-[#1E2530] flex items-center gap-2 font-serif-title">
          <Truck className="w-4 h-4 text-[#2C3A52]" />
          <span>{t('Order & Delivery Details', 'অর্ডার ও ডেলিভারির বিবরণ')}</span>
        </h2>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          <div className="p-3.5 bg-[#F6F4EF] rounded-xl border border-[#DCE0E6] space-y-1.5">
            <span className="font-semibold text-[#1E2530] flex items-center gap-1.5">
              {isReadyMadeOrder ? (
                <ShoppingBag className="w-3.5 h-3.5 text-[#2C3A52]" />
              ) : (
                <Scissors className="w-3.5 h-3.5 text-[#2C3A52]" />
              )}
              {isReadyMadeOrder ? t('Order Summary', 'অর্ডারের বিবরণ') : t('Garment Specifications', 'পোশাকের বিবরণ')}
            </span>
            <p className="text-[#1E2530] font-semibold text-sm">{garmentName}</p>
            <p className="text-xs text-[#5A6475] leading-relaxed">
              {isReadyMadeOrder
                ? t(
                    'Items are being quality-checked and packed for delivery.',
                    'আপনার অর্ডারকৃত পণ্যগুলো মান যাচাই করে ডেলিভারির জন্য প্রস্তুত করা হচ্ছে।'
                  )
                : isShopFabric
                ? t('Shop-selected fabric has been allocated.', 'শপের বাছাইকৃত কাপড় বরাদ্দ করা হয়েছে।')
                : t('A rider will collect your fabric from your doorstep.', 'রাইডার আপনার ঠিকানা থেকে কাপড় সংগ্রহ করবেন।')}
            </p>
          </div>

          <div className="p-3.5 bg-[#F6F4EF] rounded-xl border border-[#DCE0E6] space-y-1.5">
            <span className="font-semibold text-[#1E2530] flex items-center gap-1.5">
              <MapPin className="w-3.5 h-3.5 text-[#2C3A52]" />
              {isReadyMadeOrder || hasSeparateDelivery
                ? t('Delivery Address', 'ডেলিভারির ঠিকানা')
                : t('Pickup & Delivery Address', 'সংগ্রহ ও ডেলিভারির ঠিকানা')}
            </span>
            <p className="text-[#434C5E] leading-relaxed">{displayDeliveryAddress}</p>
            {displayPickupAddress && (
              <p className="text-xs text-[#5A6475] pt-1 border-t border-[#DCE0E6] leading-relaxed">
                <span className="font-semibold text-[#2C3A52]">
                  {t('Pickup:', 'পিকআপ:')}
                </span>{' '}
                {displayPickupAddress}
              </p>
            )}
          </div>
        </div>

        {orderCustomerNote && (
          <div className="p-3.5 bg-[#F6F4EF] rounded-xl border border-[#DCE0E6] text-xs space-y-1">
            <span className="font-semibold text-[#1E2530] block">
              {t('Order Note / Instructions', 'অর্ডার নোট / নির্দেশনা')}
            </span>
            <p className="text-[#434C5E] whitespace-pre-line leading-relaxed">{orderCustomerNote}</p>
          </div>
        )}
      </div>

      {/* Optional Guest Account Prompt */}
      {!isLoggedInCustomer && (
        <div className="bg-[#FCFBF8] border border-[#C5CBD4] rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3.5 shadow-xs">
          <div className="space-y-1">
            <p className="text-sm font-bold text-[#1E2530]">
              {t('Save This Order & Track Anytime Without Typing Order IDs', 'এই অর্ডারটি সংরক্ষণ করুন এবং সহজেই ট্র্যাক করুন')}
            </p>
            <p className="text-xs text-[#434C5E] leading-relaxed">
              {t(
                'We saved this order on this device for quick tracking. Create a free account with the same mobile number to keep all orders, addresses, and measurements across devices.',
                'দ্রুত ট্র্যাকিংয়ের জন্য এই অর্ডারটি আপনার ডিভাইসে সংরক্ষণ করা হয়েছে। একই মোবাইল নম্বর দিয়ে ফ্রি অ্যাকাউন্ট খুললে সব অর্ডার, ঠিকানা ও মাপ স্থায়ীভাবে সংরক্ষিত থাকবে।'
              )}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setAuthModalOpen(true)}
            className="w-full sm:w-auto shrink-0 min-h-[44px] px-4 py-2.5 bg-[#2C3A52] hover:bg-[#1E2530] text-[#FCFBF8] text-xs font-semibold rounded-xl flex items-center justify-center gap-2 cursor-pointer transition-colors"
          >
            <UserPlus className="w-4 h-4" />
            <span>{t('Create Account', 'অ্যাকাউন্ট খুলুন')}</span>
          </button>
        </div>
      )}

      {/* Action Buttons */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
        <button
          type="button"
          onClick={handleTrack}
          className="w-full sm:flex-1 min-h-[48px] px-5 py-3 bg-[#2C3A52] hover:bg-[#1E2530] text-[#FCFBF8] font-semibold rounded-xl text-sm flex items-center justify-center gap-2 shadow-sm cursor-pointer transition-colors"
        >
          <Package className="w-4 h-4" />
          <span>{t('Track Live Order Status', 'লাইভ অর্ডার ট্র্যাকিং দেখুন')}</span>
          <ArrowRight className="w-4 h-4" />
        </button>

        <button
          type="button"
          onClick={() => window.print()}
          className="w-full sm:w-auto min-h-[48px] px-5 py-3 bg-[#EFECE6] hover:bg-[#E5E0D6] border border-[#C5CBD4] text-[#1E2530] font-semibold rounded-xl text-sm flex items-center justify-center gap-2 cursor-pointer transition-colors"
        >
          <Printer className="w-4 h-4 text-[#2C3A52]" />
          <span>{t('Print Receipt', 'রসিদ প্রিন্ট করুন')}</span>
        </button>

        <button
          type="button"
          onClick={() => {
            setActiveStep('catalog');
            navigate('/catalog');
          }}
          className="w-full sm:w-auto min-h-[48px] px-5 py-3 bg-[#FCFBF8] hover:bg-[#F6F4EF] border border-[#DCE0E6] text-[#434C5E] hover:text-[#1E2530] font-semibold rounded-xl text-sm cursor-pointer transition-colors"
        >
          {t('New Order', 'নতুন অর্ডার')}
        </button>
      </div>

      {authModalOpen && (
        <Suspense fallback={null}>
          <CustomerAuthModal
            isOpen={authModalOpen}
            onClose={() => setAuthModalOpen(false)}
            defaultMode="register"
            prefillPhone={customerPhone}
            prefillName={customerName}
          />
        </Suspense>
      )}
    </div>
  );
};
