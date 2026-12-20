import { normalizeCanonicalStage } from './orderStageMeta';

export interface CustomerCancelEligibility {
  canCancel: boolean;
  reasonCode?:
    | 'ALREADY_CANCELLED'
    | 'ALREADY_DELIVERED'
    | 'PICKUP_ALREADY_COLLECTED'
    | 'WORKSHOP_IN_PROGRESS'
    | 'PACKED_OR_DISPATCHED';
  messageEn: string;
  messageBn: string;
  hasPaidOnline: boolean;
}

export const CUSTOMER_CANCEL_REASONS: Array<{
  id: string;
  labelEn: string;
  labelBn: string;
}> = [
  {
    id: 'ordered_by_mistake',
    labelEn: 'Ordered by mistake',
    labelBn: 'ভুলবশত অর্ডার করা হয়েছে',
  },
  {
    id: 'change_size_or_fabric',
    labelEn: 'Want to change garment, size, or fabric',
    labelBn: 'পোশাক, সাইজ বা কাপড় পরিবর্তন করতে চাই',
  },
  {
    id: 'delivery_time_long',
    labelEn: 'Delivery timeline does not fit my schedule',
    labelBn: 'ডেলিভারি সময় আমার প্রয়োজনের সাথে মিলছে না',
  },
  {
    id: 'change_address_or_payment',
    labelEn: 'Need to change address or payment method',
    labelBn: 'ঠিকানা বা পেমেন্ট পদ্ধতি পরিবর্তন করতে চাই',
  },
  {
    id: 'other',
    labelEn: 'Other reason',
    labelBn: 'অন্যান্য কারণ',
  },
];

const OWN_FABRIC_CANCELLABLE_STAGES = new Set([
  'order_confirmed',
  'pending',
  'confirmed',
  'pickup_scheduled',
  'deliveryman_enroute_pickup',
]);

const SHOP_FABRIC_CANCELLABLE_STAGES = new Set([
  'order_confirmed',
  'pending',
  'confirmed',
  'fabric_received_at_shop',
  'fabric_received',
]);

const READY_MADE_CANCELLABLE_RAW = new Set([
  'pending',
  'payment pending',
  'confirmed',
]);

/**
 * Determines whether a customer can self-cancel an order ("Before pickup, cutting, or dispatch").
 * Shared by both frontend UI buttons and backend enforcement so rules never drift.
 */
export function evaluateCustomerCancelEligibility(order: any): CustomerCancelEligibility {
  if (!order) {
    return {
      canCancel: false,
      reasonCode: 'ALREADY_CANCELLED',
      messageEn: 'Order not found.',
      messageBn: 'অর্ডার পাওয়া যায়নি।',
      hasPaidOnline: false,
    };
  }

  const rawStage = String(
    order.rawOrderStatus || order.order_status || order.currentStage || order.status || ''
  )
    .trim()
    .toLowerCase();
  const canonical = normalizeCanonicalStage(order.currentStage || order.status || rawStage);

  const payStatus = String(order.paymentStatus || order.payment_status || '').toLowerCase();
  const paidAmt = Number(order.advancePaid ?? order.advance_paid ?? order.paidAmount ?? 0) || 0;
  const hasPaidOnline =
    paidAmt > 0 ||
    payStatus === 'paid' ||
    payStatus === 'advance_paid' ||
    payStatus === 'partial_paid' ||
    payStatus === 'partial';

  if (canonical === 'cancelled' || rawStage === 'cancelled' || rawStage === 'returned') {
    return {
      canCancel: false,
      reasonCode: 'ALREADY_CANCELLED',
      messageEn: 'This order is already cancelled.',
      messageBn: 'এই অর্ডারটি ইতিমধ্যে বাতিল করা হয়েছে।',
      hasPaidOnline,
    };
  }

  if (canonical === 'delivered' || rawStage === 'delivered') {
    return {
      canCancel: false,
      reasonCode: 'ALREADY_DELIVERED',
      messageEn: 'Delivered orders cannot be cancelled.',
      messageBn: 'ডেলিভারি সম্পন্ন অর্ডার বাতিল করা যাবে না।',
      hasPaidOnline,
    };
  }

  const isReadyMadeOrCart = Boolean(order.isReadyMade || order.order_number || order.orderType === 'ready_made' || order.orderType === 'combined_order');

  if (isReadyMadeOrCart) {
    // Check raw ready-made status first if present (e.g., Pending, Payment Pending, Confirmed vs Processing, Packed, Shipped)
    const rmStatus = String(order.rawOrderStatus || order.order_status || '').trim().toLowerCase();
    if (rmStatus) {
      if (!READY_MADE_CANCELLABLE_RAW.has(rmStatus)) {
        return {
          canCancel: false,
          reasonCode: 'PACKED_OR_DISPATCHED',
          messageEn:
            'This order is already being packed or dispatched. Please contact our shop team for assistance.',
          messageBn:
            'এই অর্ডারটি ইতিমধ্যে প্যাকিং বা ডেলিভারির প্রক্রিয়ায় রয়েছে। সহায়তার জন্য আমাদের শপ টিমে যোগাযোগ করুন।',
          hasPaidOnline,
        };
      }
    } else if (
      canonical === 'quality_and_ironing' ||
      canonical === 'out_for_delivery' ||
      rawStage === 'ready' ||
      rawStage === 'ready_for_delivery' ||
      rawStage === 'packed'
    ) {
      return {
        canCancel: false,
        reasonCode: 'PACKED_OR_DISPATCHED',
        messageEn:
          'This order is already being packed or dispatched. Please contact our shop team for assistance.',
        messageBn:
          'এই অর্ডারটি ইতিমধ্যে প্যাকিং বা ডেলিভারির প্রক্রিয়ায় রয়েছে। সহায়তার জন্য আমাদের শপ টিমে যোগাযোগ করুন।',
        hasPaidOnline,
      };
    }

    // For combined orders, also verify none of the child tailoring items have been picked up or cut
    const children: any[] = Array.isArray(order.childTailoringOrders)
      ? order.childTailoringOrders
      : [];
    for (const child of children) {
      const childCheck = evaluateCustomerCancelEligibility({
        ...child,
        isReadyMade: false,
        order_number: undefined,
      });
      if (!childCheck.canCancel && childCheck.reasonCode !== 'ALREADY_CANCELLED') {
        return {
          ...childCheck,
          hasPaidOnline: hasPaidOnline || childCheck.hasPaidOnline,
        };
      }
    }

    return {
      canCancel: true,
      messageEn: 'Eligible for instant cancellation before packing or dispatch.',
      messageBn: 'প্যাকিং বা ডেলিভারির আগে অর্ডারটি তাৎক্ষণিক বাতিল করা যাবে।',
      hasPaidOnline,
    };
  }

  // Bespoke / Tailoring order rules
  const fabricSource =
    order.fabricSource ||
    order.fabricDetails?.fabricSource ||
    (order.orderType === 'fabric_and_tailoring' ? 'shop_fabric' : 'customer_provided');
  const isOwnFabric = fabricSource === 'customer_provided';

  if (isOwnFabric) {
    const pickupStatus = String(order.pickup?.status || '').toLowerCase();
    if (pickupStatus === 'completed' || pickupStatus === 'collected') {
      return {
        canCancel: false,
        reasonCode: 'PICKUP_ALREADY_COLLECTED',
        messageEn:
          'Your fabric has already been collected by our rider. Please contact our shop so we can safely arrange fabric return.',
        messageBn:
          'আমাদের রাইডার ইতিমধ্যে আপনার কাপড় সংগ্রহ করেছেন। নিরাপদে কাপড় ফেরত পেতে অনুগ্রহ করে শপে যোগাযোগ করুন।',
        hasPaidOnline,
      };
    }
    if (!OWN_FABRIC_CANCELLABLE_STAGES.has(canonical) && !OWN_FABRIC_CANCELLABLE_STAGES.has(rawStage)) {
      return {
        canCancel: false,
        reasonCode:
          canonical === 'fabric_received_at_shop'
            ? 'PICKUP_ALREADY_COLLECTED'
            : 'WORKSHOP_IN_PROGRESS',
        messageEn:
          'Your fabric has already arrived at our atelier or tailoring has started. Please contact our shop for help.',
        messageBn:
          'আপনার কাপড় কারখানায় পৌঁছে গেছে বা সেলাই শুরু হয়ে গেছে। সহায়তার জন্য অনুগ্রহ করে শপে যোগাযোগ করুন।',
        hasPaidOnline,
      };
    }
    return {
      canCancel: true,
      messageEn: 'Eligible for cancellation before fabric pickup is completed.',
      messageBn: 'কাপড় সংগ্রহ সম্পন্ন হওয়ার আগে অর্ডারটি বাতিল করা যাবে।',
      hasPaidOnline,
    };
  }

  // Shop-Fabric tailoring: cancellable before cutting starts
  if (!SHOP_FABRIC_CANCELLABLE_STAGES.has(canonical) && !SHOP_FABRIC_CANCELLABLE_STAGES.has(rawStage)) {
    return {
      canCancel: false,
      reasonCode: 'WORKSHOP_IN_PROGRESS',
      messageEn:
        'Fabric cutting or tailoring has already begun for this order. Please contact our shop for any changes.',
      messageBn:
        'এই অর্ডারের কাপড় কাটিং বা সেলাই শুরু হয়ে গেছে। যেকোনো পরিবর্তনের জন্য অনুগ্রহ করে শপে যোগাযোগ করুন।',
      hasPaidOnline,
    };
  }

  return {
    canCancel: true,
    messageEn: 'Eligible for cancellation before cutting begins.',
    messageBn: 'কাটিং শুরু হওয়ার আগে অর্ডারটি বাতিল করা যাবে।',
    hasPaidOnline,
  };
}
