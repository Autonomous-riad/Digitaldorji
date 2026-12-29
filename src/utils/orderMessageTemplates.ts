import {
  buildWhatsAppHref,
  getWhatsAppDigits,
  resolveShopContact,
  ShopSettingsContactLike,
} from '../config/contactInfo';

export const DEFAULT_ORDER_MESSAGE_TEMPLATES = {
  smsTemplateConfirmation:
    'প্রিয় {customerName}, আপনার ডিজিটাল দর্জি সেলাই অর্ডার {orderNumber} সফলভাবে গৃহীত হয়েছে। মোট বিল ৳{amount}। ধন্যবাদ!',
  smsTemplateFabricPicked:
    'প্রিয় {customerName}, আপনার সেলাইয়ের কাপড় ডেলিভারি ম্যান সংগ্রহ করেছে (অর্ডার {orderNumber})। ওয়ার্কশপে কাটিং শুরু হচ্ছে।',
  smsTemplateInStitching:
    'প্রিয় {customerName}, আপনার অর্ডার {orderNumber}-এর সেলাই মাস্টার কারিগরের টেবিলে চলমান রয়েছে।',
  smsTemplateReadyForDelivery:
    'প্রিয় {customerName}, আপনার পোশাক (অর্ডার {orderNumber}) কোয়ালিটি চেক ও আয়রন শেষে ডেলিভারির জন্য প্রস্তুত। মোট বিল ৳{amount}।',
  smsTemplateOutForDelivery:
    'প্রিয় {customerName}, আপনার তৈরি পোশাক (অর্ডার {orderNumber}) মান যাচাইয়ের পর ডেলিভারির জন্য রওয়ানা হয়েছে।',
  smsTemplateDelivered:
    'প্রিয় {customerName}, আপনার অর্ডার {orderNumber} সফলভাবে ডেলিভারি সম্পন্ন হয়েছে! ফিট সংক্রান্ত যেকোনো পরিবর্তনে আমাদের ফ্রি অলটারেশন সুবিধা রয়েছে। ধন্যবাদ!',
  smsTemplateCancelled:
    'প্রিয় {customerName}, আপনার অর্ডার {orderNumber} বাতিল করা হয়েছে। কোনো প্রশ্ন থাকলে আমাদের হটলাইনে ({hotline}) যোগাযোগ করুন।',
  smsTemplateAlterationUpdate:
    'প্রিয় {customerName}, আপনার অর্ডার {orderNumber}-এর ফ্রি অলটারেশনের সর্বশেষ ধাপ: {stage}। আমাদের সাথে থাকার জন্য ধন্যবাদ।',
} as const;

export type OrderMessageTemplateKey = keyof typeof DEFAULT_ORDER_MESSAGE_TEMPLATES;

const STAGE_LABEL_BN: Record<string, string> = {
  new: 'নতুন অর্ডার',
  pending: 'অপেক্ষমাণ',
  confirmed: 'নিশ্চিত',
  order_placed: 'অর্ডার গৃহীত',
  pickup_scheduled: 'পিকআপ নির্ধারিত',
  fabric_pickup_scheduled: 'পিকআপ নির্ধারিত',
  deliveryman_enroute_pickup: 'পিকআপ পথে',
  fabric_picked_up: 'কাপড় সংগ্রহ সম্পন্ন',
  picked_up: 'কাপড় সংগ্রহ সম্পন্ন',
  fabric_received: 'কাপড় ওয়ার্কশপে পৌঁছেছে',
  fabric_received_at_shop: 'কাপড় ওয়ার্কশপে পৌঁছেছে',
  cutting: 'কাটিং চলছে',
  cutting_started: 'কাটিং শুরু হয়েছে',
  cutting_in_progress: 'কাটিং চলছে',
  sewing: 'সেলাই চলমান',
  in_stitching: 'সেলাই চলমান',
  stitching_in_progress: 'সেলাই চলমান',
  quality_check: 'মান যাচাই ও আয়রন',
  quality_and_ironing: 'মান যাচাই ও আয়রন',
  processing: 'প্রস্তুত হচ্ছে',
  ready: 'ডেলিভারির জন্য প্রস্তুত',
  ready_for_delivery: 'ডেলিভারির জন্য প্রস্তুত',
  out_for_delivery: 'ডেলিভারি পথে',
  shipped: 'কুরিয়ারে পাঠানো হয়েছে',
  delivered: 'ডেলিভারি সম্পন্ন',
  cancelled: 'বাতিল',
  returned: 'ফেরত',
  alteration: 'ফ্রি অলটারেশন আপডেট',
};

export function resolveOrderTemplateKeyForStage(stage: string): OrderMessageTemplateKey | null {
  const normalized = String(stage || '').toLowerCase().trim();
  if (
    normalized === 'order_placed' ||
    normalized === 'confirmed' ||
    normalized === 'new' ||
    normalized === 'pending'
  ) {
    return 'smsTemplateConfirmation';
  }
  if (
    normalized === 'fabric_picked_up' ||
    normalized === 'picked_up' ||
    normalized === 'fabric_received' ||
    normalized === 'fabric_received_at_shop'
  ) {
    return 'smsTemplateFabricPicked';
  }
  if (
    normalized === 'in_stitching' ||
    normalized === 'stitching_in_progress' ||
    normalized === 'sewing' ||
    normalized === 'cutting' ||
    normalized === 'cutting_started' ||
    normalized === 'cutting_in_progress'
  ) {
    return 'smsTemplateInStitching';
  }
  if (
    normalized === 'ready' ||
    normalized === 'ready_for_delivery' ||
    normalized === 'quality_check' ||
    normalized === 'quality_and_ironing'
  ) {
    return 'smsTemplateReadyForDelivery';
  }
  if (normalized === 'out_for_delivery' || normalized === 'shipped') {
    return 'smsTemplateOutForDelivery';
  }
  if (normalized === 'delivered') {
    return 'smsTemplateDelivered';
  }
  if (normalized === 'cancelled' || normalized === 'returned') {
    return 'smsTemplateCancelled';
  }
  if (normalized.startsWith('alteration') || normalized === 'in_alteration') {
    return 'smsTemplateAlterationUpdate';
  }
  return null;
}

export function renderCustomerOrderMessage(
  templates: (Partial<Record<OrderMessageTemplateKey, string>> & ShopSettingsContactLike) | null | undefined,
  stage: string,
  vars: {
    customerName?: string;
    orderNumber?: string;
    amount?: number | string;
    stageLabel?: string;
    isReadyMade?: boolean;
    hotline?: string;
    shopAddress?: string;
  }
): string {
  const normalized = String(stage || '').toLowerCase().trim();
  const stageDisplay =
    vars.stageLabel || STAGE_LABEL_BN[normalized] || normalized.replace(/_/g, ' ') || 'আপডেট';

  const field = resolveOrderTemplateKeyForStage(stage);
  const customText =
    field && typeof templates?.[field] === 'string' && templates[field]!.trim()
      ? templates[field]!.trim()
      : null;

  let rawTemplate: string;
  if (customText) {
    rawTemplate = customText;
  } else if (field && !vars.isReadyMade) {
    rawTemplate = DEFAULT_ORDER_MESSAGE_TEMPLATES[field];
  } else if (normalized === 'out_for_delivery' || normalized === 'shipped') {
    rawTemplate =
      'প্রিয় {customerName}, আপনার অর্ডার {orderNumber} ডেলিভারির জন্য পাঠানো হয়েছে। মোট বিল ৳{amount}। ধন্যবাদ!';
  } else if (normalized === 'delivered') {
    rawTemplate =
      'প্রিয় {customerName}, আপনার অর্ডার {orderNumber} সফলভাবে ডেলিভারি সম্পন্ন হয়েছে। আমাদের সাথে থাকার জন্য ধন্যবাদ!';
  } else if (normalized === 'cancelled' || normalized === 'returned') {
    rawTemplate = DEFAULT_ORDER_MESSAGE_TEMPLATES.smsTemplateCancelled;
  } else if (field === 'smsTemplateReadyForDelivery') {
    rawTemplate = DEFAULT_ORDER_MESSAGE_TEMPLATES.smsTemplateReadyForDelivery;
  } else if (field === 'smsTemplateConfirmation') {
    rawTemplate =
      'প্রিয় {customerName}, আপনার অর্ডার {orderNumber} সফলভাবে গৃহীত হয়েছে। মোট বিল ৳{amount}। ধন্যবাদ!';
  } else {
    rawTemplate = 'প্রিয় {customerName}, আপনার অর্ডার {orderNumber}-এর বর্তমান ধাপ: {stage}।';
  }

  const customerName = String(vars.customerName || 'গ্রাহক').trim();
  const orderNumber = String(vars.orderNumber || '').trim();
  const amountNum = Number(vars.amount);
  const amount = Number.isFinite(amountNum)
    ? Math.round(amountNum).toLocaleString('en-US')
    : String(vars.amount ?? '0');
  const resolvedContact = resolveShopContact(templates, 'bn');
  const hotline = String(vars.hotline || resolvedContact.phoneDisplay).trim();
  const shopAddress = String(vars.shopAddress || resolvedContact.inlineAddressBn).trim();

  return rawTemplate
    .replace(/\{customerName\}/g, customerName)
    .replace(/\{orderNumber\}/g, orderNumber)
    .replace(/\{amount\}/g, amount)
    .replace(/\{stage\}/g, stageDisplay)
    .replace(/\{hotline\}/g, hotline)
    .replace(/\{shopAddress\}/g, shopAddress);
}

/**
 * Normalize a Bangladesh phone number into international digits for WhatsApp wa.me links.
 * Examples: "01712-345678" -> "8801712345678", "+8801712345678" -> "8801712345678".
 */
export function formatBangladeshWhatsAppPhone(phone?: string | null): string {
  return getWhatsAppDigits(phone);
}

export function buildWhatsAppOrderUrl(phone?: string | null, message?: string): string | null {
  const url = buildWhatsAppHref(phone, message);
  return url || null;
}
