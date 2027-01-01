import React, { Suspense, useState, useEffect } from 'react';
import { useTailor } from '../context/TailorContext';
import { useAuth } from '../context/AuthContext';
import { lazyNamed } from '../utils/lazyWithRetry';
import { saveRecentGuestOrder } from '../utils/guestOrders';
import { resolveShopContact } from '../config/contactInfo';
import { ordersApi } from '../services/api';
import {
  formatEstimatedCalendarDateRange,
  resolveDeliveryDayWindow,
  storePendingTrackContext,
} from '../utils/trackingNavigation';
import { 
  CheckCircle, 
  Truck, 
  Clock, 
  MapPin, 
  Phone, 
  Calendar, 
  Printer, 
  ArrowRight, 
  ShieldCheck, 
  PackageCheck, 
  Receipt,
  Sparkles,
  KeyRound,
  MessageCircle
} from 'lucide-react';

const CustomerAuthModal = lazyNamed(
  () => import('./customer/CustomerAuthModal'),
  'CustomerAuthModal'
);

export const OrderSuccessModal: React.FC = () => {
  const { t, lang, orders, latestCreatedOrder, shopSettings, setActiveStep, setActiveTrackingId } = useTailor();
  const shopContact = resolveShopContact(shopSettings, lang);
  const { isLoggedInCustomer } = useAuth();
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [loadedOrder, setLoadedOrder] = useState<any>(null);
  const [isLoadingOrder, setIsLoadingOrder] = useState<boolean>(!latestCreatedOrder);

  useEffect(() => {
    if (latestCreatedOrder) {
      setIsLoadingOrder(false);
      return;
    }

    // Try to load from URL /order/:orderNumber/success or query params
    const pathParts = window.location.pathname.split('/');
    const orderIdx = pathParts.indexOf('order');
    const params = new URLSearchParams(window.location.search);
    let orderNum = '';
    if (orderIdx !== -1 && pathParts[orderIdx + 1] && pathParts[orderIdx + 1] !== 'error') {
      orderNum = pathParts[orderIdx + 1];
    } else {
      orderNum = params.get('orderNumber') || params.get('orderId') || '';
    }

    if (!orderNum) {
      setIsLoadingOrder(false);
      return;
    }

    const localMatch = orders.find(o => o.orderNumber === orderNum || o.id === orderNum);
    if (localMatch) {
      setLoadedOrder(localMatch);
    }

    const trackTokenParam = params.get('track_token') || (localMatch as any)?.trackToken || '';
    const phoneParam = localMatch?.customerPhone || localMatch?.pickupAddress?.phone || '';

    if (typeof window !== 'undefined' && window.location.search.includes('phone=')) {
      const cleaned = new URLSearchParams(window.location.search);
      cleaned.delete('phone');
      window.history.replaceState(
        null,
        '',
        `${window.location.pathname}${cleaned.toString() ? `?${cleaned.toString()}` : ''}`
      );
    }

    if (trackTokenParam || phoneParam) {
      ordersApi
        .trackOrder(orderNum, phoneParam || undefined, trackTokenParam || undefined)
        .then((data) => {
          if (data?.order) {
            setLoadedOrder(data.order);
          }
        })
        .catch((err) => {
          console.warn('Failed to load order for confirmation view:', err);
        })
        .finally(() => {
          setIsLoadingOrder(false);
        });
    } else {
      setIsLoadingOrder(false);
    }
  }, [latestCreatedOrder, orders]);

  const activeOrder = latestCreatedOrder || loadedOrder;

  useEffect(() => {
    if (!isLoggedInCustomer && activeOrder) {
      const orderNum = activeOrder.orderNumber || activeOrder.order_number;
      const phoneVal =
        activeOrder.pickupAddress?.phone ||
        activeOrder.customerPhone ||
        activeOrder.customer_phone ||
        '';
      if (orderNum && phoneVal) {
        saveRecentGuestOrder({
          orderNumber: orderNum,
          phone: phoneVal,
          trackToken: activeOrder.trackToken || activeOrder.trackingToken || undefined,
          garmentSummary: activeOrder.garment?.nameEn,
          total: Number(activeOrder.grandTotal ?? activeOrder.total ?? 0) || undefined,
        });
      }
    }
  }, [isLoggedInCustomer, activeOrder]);

  if (isLoadingOrder) {
    return (
      <div className="max-w-md mx-auto text-center py-16 px-4">
        <div className="w-10 h-10 border-3 border-orange-600 border-t-transparent rounded-full animate-spin mx-auto mb-4" />
        <p className="text-sm font-semibold text-slate-700">{t('Loading order confirmation...', 'অর্ডার বিবরণ লোড হচ্ছে...')}</p>
      </div>
    );
  }

  if (!activeOrder) {
    return (
      <div className="text-center py-12">
        <p className="text-sm text-slate-600">{t('No recent order found.', 'কোনো সাম্প্রতিক অর্ডার পাওয়া যায়নি।')}</p>
        <button
          onClick={() => setActiveStep('catalog')}
          className="mt-4 px-4 py-2.5 bg-indigo-700 text-white rounded-xl text-sm font-semibold hover:bg-indigo-800 cursor-pointer"
        >
          {t('Go to Catalog', 'ক্যাটালগে যান')}
        </button>
      </div>
    );
  }

  const handleGoToTracking = () => {
    const orderNum = activeOrder.orderNumber || activeOrder.order_number;
    const phoneVal =
      activeOrder.pickupAddress?.phone ||
      activeOrder.customerPhone ||
      activeOrder.customer_phone ||
      '';
    if (orderNum) {
      storePendingTrackContext({
        orderId: orderNum,
        phone: phoneVal || undefined,
        trackToken: activeOrder.trackToken || undefined,
      });
    }
    setActiveTrackingId(activeOrder.id);
    setActiveStep('track_orders');
  };

  const handlePrintSlip = () => {
    window.print();
  };

  const deliveryWindow = resolveDeliveryDayWindow({
    division: activeOrder.deliveryAddress?.division || activeOrder.pickupAddress?.division,
    district: activeOrder.deliveryAddress?.district || activeOrder.pickupAddress?.district || activeOrder.district,
    serviceTier: activeOrder.serviceTier,
    isReadyMadeOnly: false,
  });
  const estimatedCalendarDate = formatEstimatedCalendarDateRange({
    baseDate: activeOrder.createdAt || activeOrder.created_at,
    explicitDate: activeOrder.estimatedDeliveryDate,
    minDays: deliveryWindow.minDays,
    maxDays: deliveryWindow.maxDays,
    lang,
  });
  const explicitOrderStatus =
    activeOrder.paymentStatus === 'advance_verification_pending'
      ? t('Advance Verification Pending', 'অগ্রিম যাচাই বাকি')
      : activeOrder.currentStage === 'order_placed'
      ? t('Order Confirmed', 'অর্ডার নিশ্চিত')
      : t('Confirmed & Scheduled', 'নিশ্চিত ও নির্ধারিত');
  const orderNoteText = String(activeOrder.tailorNotes || activeOrder.notes || '').trim();

  return (
    <div className="max-w-3xl mx-auto space-y-6 pb-12 animate-modalPop">
      {/* Celebration Header */}
      <div className="bg-gradient-to-br from-[#232E42] via-[#2C3A52] to-[#354662] text-[#FCFBF8] p-8 rounded-2xl border border-[#9BA3B0] shadow-sm text-center space-y-4">
        <div className="w-16 h-16 bg-[#FCFBF8]/15 text-[#E8ECF2] border border-[#C5CBD4]/40 rounded-full flex items-center justify-center mx-auto shadow-inner">
          <CheckCircle className="w-9 h-9" />
        </div>

        <div>
          <span className="text-xs font-bold text-[#E8ECF2] bg-[#1E2530]/60 px-3.5 py-1 rounded-full border border-[#9BA3B0]/50 uppercase tracking-wider">
            {explicitOrderStatus}
          </span>
          <h2 className="text-xl sm:text-2xl font-bold text-[#FCFBF8] mt-2 font-serif-title">
            {t('Your Tailoring Order is Scheduled!', 'আপনার সেলাই অর্ডারের শিডিউল সম্পন্ন!')}
          </h2>
          <p className="text-sm text-[#DCE0E6] max-w-xl mx-auto mt-1 leading-relaxed">
            {t(
              'Our master tailors have received your specifications and your order is now queued in our atelier workflow.',
              'আমাদের মাস্টার টেইলার আপনার পোশাকের মাপ ও ডিজাইন বুঝে পেয়েছেন এবং কাজ শুরু হয়েছে।'
            )}
          </p>
        </div>

        {/* Order Reference Number Banner */}
        <div className="bg-[#1E2530]/75 border border-[#9BA3B0]/40 p-4 rounded-xl inline-flex flex-col sm:flex-row items-center gap-4 text-left">
          <div>
            <span className="text-xs text-[#C5CBD4] block">{t('Order Tracking Number:', 'অর্ডার ট্র্যাকিং নম্বর:')}</span>
            <span className="text-xl font-black text-[#FCFBF8] font-mono tracking-wider tabular-nums">
              {activeOrder.orderNumber || activeOrder.order_number}
            </span>
          </div>
          <div className="hidden sm:block w-px h-8 bg-[#9BA3B0]/40"></div>
          <div>
            <span className="text-xs text-[#C5CBD4] block">{t('Order Status:', 'অর্ডার স্ট্যাটাস:')}</span>
            <span className="text-sm font-bold text-[#FCFBF8]">{explicitOrderStatus}</span>
          </div>
          <div className="hidden sm:block w-px h-8 bg-[#9BA3B0]/40"></div>
          <div>
            <span className="text-xs text-[#C5CBD4] block">{t('Estimated Delivery Date:', 'সম্ভাব্য ডেলিভারি তারিখ:')}</span>
            <span className="text-sm font-bold text-[#FCFBF8]">
              {estimatedCalendarDate}
            </span>
          </div>
        </div>

        {/* Guest Tracking Callout */}
        {!isLoggedInCustomer && (
          <div className="bg-[#FCFBF8]/10 border border-[#C5CBD4]/30 rounded-xl p-3.5 max-w-xl mx-auto text-left text-xs text-[#EFECE6] flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
            <div className="space-y-1">
              <span className="font-bold text-[#FCFBF8] flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5" />
                {t('Private Order Tracking Token', 'নিরাপদ অর্ডার ট্র্যাকিং টোকেন')}
              </span>
              <p className="text-xs text-[#DCE0E6] leading-relaxed">
                {t(
                  'Keep your private tracking token safe — you will need it along with your Order ID to look up this order without logging in.',
                  'আপনার গোপন ট্র্যাকিং টোকেনটি সংরক্ষণ করুন — লগইন ছাড়াই অর্ডার ট্র্যাক করতে অর্ডার আইডির সাথে এটি প্রয়োজন হবে।'
                )}
              </p>
              {(activeOrder.trackToken || activeOrder.trackingToken) && (
                <code className="inline-block mt-1 px-2.5 py-1 rounded-md bg-[#1E2530]/90 border border-[#9BA3B0]/40 font-mono text-[11px] font-bold text-[#FCFBF8] select-all break-all">
                  {activeOrder.trackToken || activeOrder.trackingToken}
                </code>
              )}
            </div>
            <button
              onClick={() => setAuthModalOpen(true)}
              className="shrink-0 px-3.5 py-2 bg-[#FCFBF8] hover:bg-[#EFECE6] text-[#1E2530] rounded-lg text-xs font-bold transition-colors cursor-pointer flex items-center gap-1 shadow-xs"
            >
              <KeyRound className="w-3 h-3 text-[#2C3A52]" />
              <span>{t('Save Profile (Optional)', 'অ্যাকাউন্ট খুলুন')}</span>
            </button>
          </div>
        )}
      </div>

      {/* Summary Card for Print or Quick Reference */}
      <div id="printable-tailor-slip" className="bg-[#FCFBF8] p-6 sm:p-8 rounded-2xl border border-[#DCE0E6] shadow-xs space-y-6">
        <div className="flex items-center justify-between pb-4 border-b border-[#DCE0E6]">
          <div>
            <h3 className="text-lg font-bold text-[#1E2530] font-serif-title">
              Digital Dorji Atelier • ডিজিটাল দর্জি
            </h3>
            <p className="text-xs text-[#434C5E]">
              {t('Official Customer Receipt & Atelier Workshop Slip', 'গ্রাহক রসিদ ও ওয়ার্কশপ স্লিপ')}
            </p>
          </div>
          <div className="text-right">
            <span className="text-xs text-[#434C5E] block">{t('Date:', 'তারিখ:')}</span>
            <span className="text-xs font-bold text-[#1E2530]">
              {new Date(activeOrder.createdAt || activeOrder.created_at || Date.now()).toLocaleDateString('en-GB')}
            </span>
          </div>
        </div>

        {/* Two Col Info */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 text-xs">
          <div className="space-y-2 p-4 bg-[#F6F4EF] rounded-xl border border-[#DCE0E6]">
            <h4 className="font-bold text-[#1E2530] flex items-center gap-1.5 text-xs pb-1 border-b border-[#DCE0E6]">
              <MapPin className="w-3.5 h-3.5 text-[#2C3A52]" />
              {t('Doorstep Delivery Address', 'ডেলিভারি ঠিকানা')}
            </h4>
            <p className="font-bold text-[#1E2530]">{activeOrder.pickupAddress?.fullName || activeOrder.customerName || activeOrder.customer_name || 'Customer'}</p>
            <p className="text-[#1E2530] font-mono">{activeOrder.pickupAddress?.phone || activeOrder.customerPhone || activeOrder.customer_phone || 'N/A'}</p>
            <p className="text-[#434C5E]">{activeOrder.pickupAddress?.streetAddress || activeOrder.delivery_address || ''}{activeOrder.pickupAddress?.apartmentFloor ? `, ${activeOrder.pickupAddress.apartmentFloor}` : ''}</p>
            <p className="text-[#434C5E]">{activeOrder.pickupAddress?.area || activeOrder.area || ''}{activeOrder.pickupAddress?.division || activeOrder.district ? `, ${activeOrder.pickupAddress?.division || activeOrder.district}` : ''}</p>
            <div className="pt-2 font-bold text-[#2C3A52]">
              📅 Schedule: {activeOrder.pickupAddress?.pickupDate || 'Scheduled'} ({(activeOrder.pickupAddress?.pickupSlot || (activeOrder.pickupAddress as any)?.pickupTimeSlot || 'morning').toUpperCase()})
            </div>
          </div>

          <div className="space-y-2 p-4 bg-[#F6F4EF] rounded-xl border border-[#DCE0E6]">
            <h4 className="font-bold text-[#1E2530] flex items-center gap-1.5 text-xs pb-1 border-b border-[#DCE0E6]">
              <PackageCheck className="w-3.5 h-3.5 text-[#2C3A52]" />
              {t('Garment & Fabric Details', 'পোশাক ও কাপড়ের বিবরণ')}
            </h4>
            <p className="font-bold text-[#1E2530]">{t(activeOrder.garment?.nameEn || 'Bespoke Garment', activeOrder.garment?.nameBn || 'কাস্টম পোশাক')}</p>
            <p className="text-[#434C5E]"><strong>{t('Fabric: ', 'কাপড়: ')}</strong>{activeOrder.fabricDetails?.fabricType || 'Premium Fabric'} ({activeOrder.fabricDetails?.lengthGaz || 3} Gaz)</p>
            <p className="text-[#434C5E]"><strong>{t('Color: ', 'রং: ')}</strong>{activeOrder.fabricDetails?.colorName || 'As Provided'}</p>
            <p className="text-[#434C5E]"><strong>{t('Payment Method: ', 'পেমেন্ট: ')}</strong>{(activeOrder.paymentMethod || activeOrder.payment_method || 'COD').toUpperCase()} ({activeOrder.paymentStatus || activeOrder.payment_status || 'Pending'})</p>
            <div className="pt-2 font-black text-[#1E2530] text-sm font-mono">
              {t('Grand Total: ৳', 'সর্বমোট: ৳')}{activeOrder.grandTotal ?? activeOrder.total ?? 0}
            </div>
          </div>
        </div>

        {orderNoteText && (
          <div className="p-4 bg-[#F6F4EF] rounded-xl border border-[#DCE0E6] text-xs space-y-1">
            <h4 className="font-bold text-[#1E2530]">
              {t('Order Note / Tailor Instructions', 'অর্ডার নোট / দর্জির নির্দেশনা')}
            </h4>
            <p className="text-[#434C5E] whitespace-pre-line leading-relaxed">{orderNoteText}</p>
          </div>
        )}

        {/* Action Buttons */}
        <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-4 border-t border-[#DCE0E6]">
          <button
            onClick={handlePrintSlip}
            className="w-full sm:w-auto px-4 py-2.5 rounded-xl border border-[#C5CBD4] bg-[#FCFBF8] hover:bg-[#EFECE6] text-[#1E2530] text-sm font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
          >
            <Printer className="w-4 h-4 text-[#434C5E]" />
            <span>{t('Print Order Receipt', 'রসিদ প্রিন্ট করুন')}</span>
          </button>

          <div className="flex items-center gap-2 w-full sm:w-auto">
            <button
              onClick={() => setActiveStep('catalog')}
              className="flex-1 sm:flex-none px-4 py-2.5 rounded-xl border border-[#C5CBD4] bg-[#EFECE6] hover:bg-[#E2DDD4] text-[#1E2530] text-sm font-semibold cursor-pointer"
            >
              {t('Order Another Garment', 'নতুন পোশাক সেলাই')}
            </button>

            <button
              onClick={handleGoToTracking}
              className="flex-1 sm:flex-none px-6 py-2.5 rounded-xl bg-[#2C3A52] hover:bg-[#1F2A3D] text-[#FCFBF8] text-sm font-bold flex items-center justify-center gap-1.5 shadow-sm transition-colors cursor-pointer"
            >
              <Truck className="w-4 h-4 text-[#FCFBF8]" />
              <span>{t('Track Live Progress', 'লাইভ অগ্রগতি দেখুন')}</span>
              <ArrowRight className="w-3.5 h-3.5 text-[#FCFBF8]" />
            </button>
          </div>
        </div>

        {/* Support Contact Line (Single Source of Truth) */}
        <div className="pt-3 border-t border-[#DCE0E6] flex flex-wrap items-center justify-between gap-2 text-xs text-[#434C5E]">
          <span>{t('Need help with this order?', 'এই অর্ডার নিয়ে সহায়তা প্রয়োজন?')}</span>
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
                  `Hello ${shopContact.shopName}, I have a question about order #${activeOrder.orderNumber || activeOrder.order_number || ''}.`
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

      {authModalOpen && (
        <Suspense fallback={null}>
          <CustomerAuthModal
            isOpen={authModalOpen}
            onClose={() => setAuthModalOpen(false)}
            defaultMode="register"
            prefillPhone={
              activeOrder.pickupAddress?.phone ||
              activeOrder.customerPhone ||
              activeOrder.customer_phone ||
              ''
            }
            prefillName={
              activeOrder.pickupAddress?.fullName ||
              activeOrder.customerName ||
              activeOrder.customer_name ||
              ''
            }
          />
        </Suspense>
      )}
    </div>
  );
};
