export const DEFAULT_SMS_TEMPLATES = {
  smsTemplateConfirmation:
    'প্রিয় {customerName}, আপনার ডিজিটাল দর্জি সেলাই অর্ডার {orderNumber} সফলভাবে গৃহীত হয়েছে। মোট বিল ৳{amount}। ধন্যবাদ!',
  smsTemplateFabricPicked:
    'প্রিয় {customerName}, আপনার সেলাইয়ের কাপড় ডেলিভারি ম্যান সংগ্রহ করেছে (অর্ডার {orderNumber})। ওয়ার্কশপে কাটিং শুরু হচ্ছে।',
  smsTemplateInStitching:
    'প্রিয় {customerName}, আপনার অর্ডার {orderNumber}-এর সেলাই মাস্টার কারিগরের টেবিলে চলমান রয়েছে।',
  smsTemplateOutForDelivery:
    'প্রিয় {customerName}, আপনার তৈরি পোশাক (অর্ডার {orderNumber}) মান যাচাইয়ের পর ডেলিভারির জন্য রওয়ানা হয়েছে।',
} as const;

export type SmsTemplateField = keyof typeof DEFAULT_SMS_TEMPLATES;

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
};

export function resolveTemplateFieldForStage(stage: string): SmsTemplateField | null {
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
  if (normalized === 'out_for_delivery' || normalized === 'shipped') {
    return 'smsTemplateOutForDelivery';
  }
  return null;
}

export function renderSmsTemplate(
  settings: Record<string, any> | undefined,
  stage: string,
  vars: {
    customerName?: string;
    orderNumber?: string;
    amount?: number | string;
    stageLabel?: string;
  }
): string {
  const field = resolveTemplateFieldForStage(stage);
  const stageDisplay =
    vars.stageLabel || STAGE_LABEL_BN[String(stage || '').toLowerCase()] || String(stage || '').replace(/_/g, ' ');

  const rawTemplate = field
    ? (typeof settings?.[field] === 'string' && settings[field].trim()
        ? settings[field].trim()
        : DEFAULT_SMS_TEMPLATES[field])
    : `প্রিয় {customerName}, আপনার অর্ডার {orderNumber}-এর বর্তমান ধাপ: {stage}।`;

  const customerName = String(vars.customerName || 'গ্রাহক').trim();
  const orderNumber = String(vars.orderNumber || '').trim();
  const amount = vars.amount !== undefined && vars.amount !== null ? String(vars.amount) : '0';

  return rawTemplate
    .replace(/\{customerName\}/g, customerName)
    .replace(/\{orderNumber\}/g, orderNumber)
    .replace(/\{amount\}/g, amount)
    .replace(/\{stage\}/g, stageDisplay);
}

/**
 * Strip internal-only operational fields (like SMS notification templates)
 * before returning shop settings on the public storefront API.
 */
export function getPublicShopSettings(settings: Record<string, any> | undefined): Record<string, any> {
  if (!settings || typeof settings !== 'object') return {};
  const {
    smsTemplateConfirmation: _c,
    smsTemplateFabricPicked: _f,
    smsTemplateInStitching: _s,
    smsTemplateOutForDelivery: _d,
    ...publicFields
  } = settings;
  return publicFields;
}
