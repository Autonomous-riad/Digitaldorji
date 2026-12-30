import { OrderNotification } from '../types/notifications';

export interface StageMeta {
  stageKey: string;
  stageTitleEn: string;
  stageTitleBn: string;
  customerDescEn: string;
  customerDescBn: string;
  iconType:
    | 'order_placed'
    | 'pickup'
    | 'transit'
    | 'fabric_picked'
    | 'cutting'
    | 'sewing'
    | 'qc'
    | 'ready'
    | 'delivery'
    | 'delivered'
    | 'cancelled'
    | 'payment'
    | 'info';
}

export const CANONICAL_STAGE_ORDER = [
  'order_placed',
  'confirmed',
  'pickup_scheduled',
  'deliveryman_enroute_pickup',
  'fabric_received_at_shop',
  'cutting_in_progress',
  'stitching_in_progress',
  'quality_and_ironing',
  'ready',
  'out_for_delivery',
  'delivered',
] as const;

export function normalizeStageKey(stage: string | undefined | null): string {
  const raw = String(stage || '').trim().toLowerCase();
  if (!raw) return 'order_placed';

  switch (raw) {
    case 'new':
    case 'pending':
    case 'payment_pending':
    case 'payment pending':
    case 'order_placed':
    case 'order placed':
      return 'order_placed';
    case 'confirmed':
      return 'confirmed';
    case 'pickup_scheduled':
    case 'fabric_pickup_scheduled':
    case 'scheduled':
      return 'pickup_scheduled';
    case 'deliveryman_enroute_pickup':
    case 'in_transit':
    case 'enroute_pickup':
      return 'deliveryman_enroute_pickup';
    case 'fabric_received':
    case 'fabric_picked':
    case 'fabric_picked_up':
    case 'fabric_received_at_shop':
    case 'picked_up':
      return 'fabric_received_at_shop';
    case 'cutting':
    case 'cutting_started':
    case 'cutting_in_progress':
      return 'cutting_in_progress';
    case 'sewing':
    case 'stitching':
    case 'in_stitching':
    case 'stitching_in_progress':
      return 'stitching_in_progress';
    case 'quality_check':
    case 'quality_and_ironing':
    case 'processing':
    case 'packed':
    case 'qc':
      return 'quality_and_ironing';
    case 'ready':
    case 'ready_for_delivery':
      return 'ready';
    case 'out_for_delivery':
    case 'shipped':
      return 'out_for_delivery';
    case 'delivered':
    case 'completed':
      return 'delivered';
    case 'cancelled':
    case 'canceled':
      return 'cancelled';
    case 'returned':
      return 'returned';
    default:
      return raw;
  }
}

export const normalizeCanonicalStage = normalizeStageKey;

/**
 * Single authoritative mapping from Ready-Made `order_status` to canonical stage key.
 * Used identically across Customer, Tracking, Orders, Logistics, Payments, Dashboard, and Reports.
 */
export function mapReadyMadeStatusToStage(status: string | undefined | null): string {
  const s = String(status || '').trim().toLowerCase();
  if (!s || s === 'payment pending' || s === 'payment_pending' || s === 'pending' || s === 'new') {
    return 'order_placed';
  }
  if (s === 'confirmed') return 'confirmed';
  if (s === 'processing' || s === 'packed' || s === 'quality_check' || s === 'quality_and_ironing') {
    return 'quality_and_ironing';
  }
  if (s === 'ready' || s === 'ready_for_delivery') return 'ready';
  if (s === 'shipped' || s === 'out_for_delivery') return 'out_for_delivery';
  if (s === 'delivered' || s === 'completed') return 'delivered';
  if (s === 'cancelled' || s === 'canceled') return 'cancelled';
  if (s === 'returned') return 'returned';
  return normalizeStageKey(s);
}

/**
 * Reverse mapping from canonical stage key to Ready-Made `order_status`.
 */
export function mapStageToReadyMadeStatus(stage: string | undefined | null): string {
  const norm = normalizeStageKey(stage);
  switch (norm) {
    case 'order_placed':
      return 'Payment Pending';
    case 'confirmed':
      return 'Confirmed';
    case 'pickup_scheduled':
    case 'deliveryman_enroute_pickup':
    case 'fabric_received_at_shop':
    case 'cutting_in_progress':
    case 'stitching_in_progress':
    case 'quality_and_ironing':
      return 'Processing';
    case 'ready':
      return 'Ready';
    case 'out_for_delivery':
      return 'Shipped';
    case 'delivered':
      return 'Delivered';
    case 'cancelled':
      return 'Cancelled';
    case 'returned':
      return 'Returned';
    default:
      return 'Confirmed';
  }
}

export function getStageMeta(stage: string | undefined | null): StageMeta {
  const raw = String(stage || '').trim().toLowerCase();

  // Explicit non-stage timeline event types (financial & operational history)
  if (raw === 'cod_collected') {
    return {
      stageKey: 'cod_collected',
      stageTitleEn: 'COD Collected',
      stageTitleBn: 'সিওডি আদায় সম্পন্ন',
      customerDescEn: 'Cash on delivery payment has been collected.',
      customerDescBn: 'ক্যাশ অন ডেলিভারি পেমেন্ট সফলভাবে আদায় হয়েছে।',
      iconType: 'payment',
    };
  }
  if (raw === 'payment_verified' || raw === 'payment_paid') {
    return {
      stageKey: 'payment_verified',
      stageTitleEn: 'Payment Verified',
      stageTitleBn: 'পেমেন্ট নিশ্চিত হয়েছে',
      customerDescEn: 'Order payment has been verified and recorded.',
      customerDescBn: 'অর্ডারের পেমেন্ট যাচাই ও রেকর্ড সম্পন্ন হয়েছে।',
      iconType: 'payment',
    };
  }
  if (raw === 'payment_reversed') {
    return {
      stageKey: 'payment_reversed',
      stageTitleEn: 'Payment Reversed',
      stageTitleBn: 'পেমেন্ট রিভার্স করা হয়েছে',
      customerDescEn: 'Previous payment collection was reversed.',
      customerDescBn: 'পূর্ববর্তী পেমেন্ট আদায় রিভার্স করা হয়েছে।',
      iconType: 'payment',
    };
  }
  if (raw === 'refund_issued' || raw === 'refunded') {
    return {
      stageKey: 'refund_issued',
      stageTitleEn: 'Refund Issued',
      stageTitleBn: 'রিফান্ড সম্পন্ন',
      customerDescEn: 'Refund has been processed for this order.',
      customerDescBn: 'এই অর্ডারের রিফান্ড প্রক্রিয়া সম্পন্ন হয়েছে।',
      iconType: 'payment',
    };
  }
  if (raw === 'staff_assigned') {
    return {
      stageKey: 'staff_assigned',
      stageTitleEn: 'Staff Assigned',
      stageTitleBn: 'কর্মী নির্ধারিত',
      customerDescEn: 'Tailor or rider assignment updated.',
      customerDescBn: 'টেইলার বা রাইডার অ্যাসাইনমেন্ট আপডেট হয়েছে।',
      iconType: 'info',
    };
  }
  if (raw === 'order_note') {
    return {
      stageKey: 'order_note',
      stageTitleEn: 'Workshop Note Updated',
      stageTitleBn: 'ওয়ার্কশপ নোট আপডেট',
      customerDescEn: 'Internal workshop note was updated.',
      customerDescBn: 'অভ্যন্তরীণ ওয়ার্কশপ নোট আপডেট করা হয়েছে।',
      iconType: 'info',
    };
  }

  const normalized = normalizeStageKey(stage);

  switch (normalized) {
    case 'order_placed':
      return {
        stageKey: 'order_placed',
        stageTitleEn: 'Order Placed',
        stageTitleBn: 'অর্ডার গৃহীত হয়েছে',
        customerDescEn: 'Your order has been received and is awaiting confirmation.',
        customerDescBn: 'আপনার অর্ডারটি গৃহীত হয়েছে এবং নিশ্চিতকরণের অপেক্ষায় আছে।',
        iconType: 'order_placed',
      };

    case 'confirmed':
      return {
        stageKey: 'confirmed',
        stageTitleEn: 'Order Confirmed',
        stageTitleBn: 'অর্ডার নিশ্চিত হয়েছে',
        customerDescEn: 'Your order is confirmed and queued for preparation.',
        customerDescBn: 'আপনার অর্ডারটি নিশ্চিত হয়েছে এবং প্রস্তুতির তালিকায় যুক্ত হয়েছে।',
        iconType: 'order_placed',
      };

    case 'pickup_scheduled':
      return {
        stageKey: 'pickup_scheduled',
        stageTitleEn: 'Fabric Pickup Scheduled',
        stageTitleBn: 'কাপড় সংগ্রহের সময় নির্ধারিত',
        customerDescEn: 'Our doorstep rider pickup schedule has been booked for your address.',
        customerDescBn: 'আপনার ঠিকানা থেকে কাপড় সংগ্রহের জন্য রাইডার পিকআপ সময় নির্ধারণ করা হয়েছে।',
        iconType: 'pickup',
      };

    case 'deliveryman_enroute_pickup':
      return {
        stageKey: 'deliveryman_enroute_pickup',
        stageTitleEn: 'Rider En Route for Pickup',
        stageTitleBn: 'রাইডার কাপড় সংগ্রহ করতে আসছেন',
        customerDescEn: 'Our pickup rider is on the way to collect your unstitched fabric.',
        customerDescBn: 'আমাদের রাইডার আপনার বাসা থেকে কাপড় সংগ্রহ করতে রওনা হয়েছেন।',
        iconType: 'transit',
      };

    case 'fabric_received_at_shop':
      return {
        stageKey: 'fabric_received_at_shop',
        stageTitleEn: 'Fabric Picked Up & Received',
        stageTitleBn: 'কাপড় সংগ্রহ সম্পন্ন ও কারখানায় প্রাপ্ত',
        customerDescEn: 'Your fabric has been collected and safely checked into the Master Atelier.',
        customerDescBn: 'আপনার কাপড় সংগ্রহ করা হয়েছে এবং নিরাপদে ওয়ার্কশপে পৌঁছেছে।',
        iconType: 'fabric_picked',
      };

    case 'cutting_in_progress':
      return {
        stageKey: 'cutting_in_progress',
        stageTitleEn: 'Master Tailor Cutting',
        stageTitleBn: 'মাস্টার কাটিং চলমান',
        customerDescEn: 'Master tailor is drafting your custom pattern and precision-cutting the fabric.',
        customerDescBn: 'মাস্টার টেইলার আপনার মাপ অনুযায়ী নিখুঁতভাবে কাপড় কাটিং করছেন।',
        iconType: 'cutting',
      };

    case 'stitching_in_progress':
      return {
        stageKey: 'stitching_in_progress',
        stageTitleEn: 'Sewing in Progress',
        stageTitleBn: 'সেলাই ও কারিগরির কাজ চলছে',
        customerDescEn: 'Senior artisans are stitching your bespoke garment with hand-finished precision.',
        customerDescBn: 'দক্ষ কারিগর আপনার পোশাকের সেলাই ও সূক্ষ্ম কারিগরি কাজ করছেন।',
        iconType: 'sewing',
      };

    case 'quality_and_ironing':
      return {
        stageKey: 'quality_and_ironing',
        stageTitleEn: 'Quality Check & Ironing (QC)',
        stageTitleBn: 'মান যাচাই ও ইস্ত্রি (QC)',
        customerDescEn: 'Your order is undergoing quality inspection, steam pressing, and packing.',
        customerDescBn: 'আপনার পোশাকের মান যাচাই, স্টিম আয়রন এবং প্যাকিং চলছে।',
        iconType: 'qc',
      };

    case 'ready':
      return {
        stageKey: 'ready',
        stageTitleEn: 'Ready for Delivery',
        stageTitleBn: 'ডেলিভারির জন্য প্রস্তুত',
        customerDescEn: 'Your order passed quality check and is packed and ready for dispatch.',
        customerDescBn: 'আপনার অর্ডারটির মান যাচাই সম্পন্ন হয়েছে এবং ডেলিভারির জন্য প্রস্তুত।',
        iconType: 'ready',
      };

    case 'out_for_delivery':
      return {
        stageKey: 'out_for_delivery',
        stageTitleEn: 'Out for Delivery',
        stageTitleBn: 'ডেলিভারির পথে',
        customerDescEn: 'Our delivery rider / courier is on the way to your doorstep.',
        customerDescBn: 'ডেলিভারি রাইডার / কুরিয়ার আপনার পোশাক নিয়ে ঠিকানার উদ্দেশ্যে রওনা দিয়েছেন।',
        iconType: 'delivery',
      };

    case 'delivered':
      return {
        stageKey: 'delivered',
        stageTitleEn: 'Delivered',
        stageTitleBn: 'ডেলিভারি সম্পন্ন',
        customerDescEn: 'Your order has been delivered! Enjoy our 7-day free alteration guarantee.',
        customerDescBn: 'আপনার পোশাক সফলভাবে ডেলিভারি হয়েছে! ৭ দিনের ফ্রি অলটারেশন সুবিধা উপভোগ করুন।',
        iconType: 'delivered',
      };

    case 'cancelled':
      return {
        stageKey: 'cancelled',
        stageTitleEn: 'Cancelled',
        stageTitleBn: 'অর্ডার বাতিল',
        customerDescEn: 'This order has been cancelled.',
        customerDescBn: 'এই অর্ডারটি বাতিল করা হয়েছে।',
        iconType: 'cancelled',
      };

    case 'returned':
      return {
        stageKey: 'returned',
        stageTitleEn: 'Returned',
        stageTitleBn: 'ফেরত এসেছে',
        customerDescEn: 'This order has been returned.',
        customerDescBn: 'এই অর্ডারটি ফেরত এসেছে।',
        iconType: 'cancelled',
      };

    default:
      return {
        stageKey: normalized,
        stageTitleEn: normalized.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()),
        stageTitleBn: 'অর্ডার আপডেট',
        customerDescEn: 'Your order status has been updated.',
        customerDescBn: 'আপনার অর্ডারের স্ট্যাটাস আপডেট করা হয়েছে।',
        iconType: 'info',
      };
  }
}

export function createNotificationFromOrder(
  order: any,
  stage: string,
  customNote?: string
): OrderNotification {
  const meta = getStageMeta(stage);
  const normalizedIcon: OrderNotification['iconType'] =
    meta.iconType === 'qc' || meta.iconType === 'payment' || meta.iconType === 'cancelled'
      ? 'info'
      : (meta.iconType as OrderNotification['iconType']);

  return {
    id: `notif-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
    orderId: order?.id || order?.orderNumber || 'order',
    orderNumber: order?.orderNumber || order?.order_number || order?.id || 'ORDER',
    customerPhone: order?.customerPhone || order?.pickupAddress?.phone || order?.customer_phone,
    customerEmail: order?.customerEmail || order?.customer_email,
    customerName: order?.customerName || order?.customer_name,
    garmentNameEn: order?.garment?.nameEn || order?.garmentName,
    garmentNameBn: order?.garment?.nameBn,
    stage: meta.stageKey,
    stageTitleEn: meta.stageTitleEn,
    stageTitleBn: meta.stageTitleBn,
    messageEn: customNote || meta.customerDescEn,
    messageBn: customNote || meta.customerDescBn,
    timestamp: new Date().toISOString(),
    read: false,
    iconType: normalizedIcon,
    riderName: order?.assignedDeliveryMan?.name || order?.assignedRider,
    tailorName: order?.masterTailorName || order?.assignedTailor,
  };
}

export function getCanonicalStageIndex(stage: string | undefined | null): number {
  const norm = normalizeStageKey(stage);
  const idx = CANONICAL_STAGE_ORDER.indexOf(norm as any);
  return idx >= 0 ? idx : 0;
}

export function formatStageLabel(stage: string | undefined | null, lang: 'en' | 'bn' = 'en'): string {
  const meta = getStageMeta(stage);
  return lang === 'bn' ? meta.stageTitleBn : meta.stageTitleEn;
}
