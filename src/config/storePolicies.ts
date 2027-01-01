/**
 * SINGLE SOURCE OF TRUTH — Store Policies (Alteration, Exchange, Cancellation, Refunds, Split Delivery)
 *
 * All product pages, cart/checkout notices, legal pages (Refund, Shipping, Terms, About),
 * and FAQ read from these shared helpers so customer-facing copy never contradicts itself.
 */

import { DeliveryFeeConfig, formatDeliveryMoney } from './deliveryFees';

export interface UnifiedPolicyCopy {
  /** Custom tailoring 7-day free doorstep alteration */
  customAlterationShort: string;
  customAlterationFull: string;
  /** Ready-made 7-day size exchange if unworn with original tags */
  readyMadeExchangeShort: string;
  readyMadeExchangeFull: string;
  /** Cancellation before cutting / dispatch */
  cancellationShort: string;
  cancellationFull: string;
  /** Prepaid refunds within 3-7 business days */
  prepaidRefundShort: string;
  prepaidRefundFull: string;
  /** Own-fabric 3km local zone: both pickup and delivery FREE */
  ownFabricLocalZoneShort: string;
  ownFabricLocalZoneFull: string;
  /** Split delivery vs combined delivery */
  splitDeliveryShort: string;
  splitDeliveryFull: string;
}

const BN_DIGITS = ['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯'];
function toBn(val: number | string): string {
  return String(val).replace(/\d/g, (d) => BN_DIGITS[Number(d)] ?? d);
}

export function buildUnifiedStorePolicies(
  lang: 'en' | 'bn',
  config: DeliveryFeeConfig,
  options?: { radiusKm?: number; alterationDays?: number }
): UnifiedPolicyCopy {
  const radiusKm = options?.radiusKm ?? 3;
  const altDays = options?.alterationDays ?? 7;
  const ctgFeeStr = formatDeliveryMoney(config.chattogramLocalFee, lang);
  const freeAboveStr =
    config.freeDeliveryAbove !== null
      ? formatDeliveryMoney(config.freeDeliveryAbove, lang)
      : null;

  if (lang === 'bn') {
    const rBn = toBn(radiusKm);
    const dBn = toBn(altDays);
    return {
      customAlterationShort: `কাস্টম টেইলারিং অর্ডারে ডেলিভারির ${dBn} দিনের মধ্যে ফ্রি ডোরস্টেপ অলটারেশন`,
      customAlterationFull: `শুধুমাত্র কাস্টম টেইলারিং অর্ডারের (নিজস্ব কাপড় ও শপ ফ্যাব্রিক উভয়ই) ক্ষেত্রে ডেলিভারির ${dBn} দিনের মধ্যে ফিটিং সমন্বয়ের জন্য ফ্রি ডোরস্টেপ পিকআপ ও অলটারেশন সুবিধা প্রযোজ্য। রেডিমেড পোশাক ও অ্যাক্সেসরিজে ফ্রি অলটারেশন প্রযোজ্য নয়।`,
      readyMadeExchangeShort: `অব্যবহৃত ও মূল ট্যাগ অক্ষত থাকলে ${dBn} দিনের মধ্যে সাইজ এক্সচেঞ্জ`,
      readyMadeExchangeFull: `রেডিমেড পোশাক ও অ্যাক্সেসরিজ অব্যবহৃত অবস্থায় ও মূল ট্যাগ অক্ষত থাকলে ডেলিভারির ${dBn} দিনের মধ্যে সাইজ পরিবর্তন (এক্সচেঞ্জ) করা যাবে।`,
      cancellationShort: 'কাটিং (টেইলারিং) বা ডিসপ্যাচ (রেডিমেড) শুরুর আগে সম্পূর্ণ ফ্রি বাতিল',
      cancellationFull:
        'কাস্টম টেইলারিংয়ে কাপড় কাটিং শুরু হওয়ার আগে এবং রেডিমেড অর্ডারে ডিসপ্যাচ হওয়ার আগে যেকোনো সময় কোনো চার্জ ছাড়াই অর্ডার বাতিল করা যাবে।',
      prepaidRefundShort: 'অগ্রিম পেমেন্টের রিফান্ড ৩–৭ কর্মদিবসের মধ্যে',
      prepaidRefundFull:
        'বাতিলকৃত অর্ডারে কোনো অগ্রিম অনলাইন পেমেন্ট থাকলে ৩–৭ কর্মদিবসের মধ্যে মূল পেমেন্ট মাধ্যমে (বিকাশ/নগদ/কার্ড) সম্পূর্ণ রিফান্ড করা হবে।',
      ownFabricLocalZoneShort: `নিজস্ব কাপড়ে সেলাইয়ে লোকাল ${rBn} কি.মি. এলাকায় পিকআপ ও ডেলিভারি উভয়ই ফ্রি (৳০)`,
      ownFabricLocalZoneFull: `নিজস্ব কাপড়ে কাস্টম টেইলারিং অর্ডারে আমাদের লোকাল ${rBn} কি.মি. সার্ভিস জোনের ভেতরে কাপড় পিকআপ এবং তৈরি পোশাক ডেলিভারি—উভয়ই সম্পূর্ণ ফ্রি (৳০)।`,
      splitDeliveryShort: freeAboveStr
        ? `${freeAboveStr}+ অর্ডারে কম্বাইন্ড ও স্প্লিট উভয় ডেলিভারিই ফ্রি; ৩ কি.মি. জোনে নিজস্ব কাপড়ের পার্সেল সবসময় ফ্রি`
        : `স্প্লিট ডেলিভারিতে প্রতিটি প্রযোজ্য পার্সেলে জোন ফি (${ctgFeeStr}) প্রযোজ্য; ৩ কি.মি. জোনে নিজস্ব কাপড়ের পার্সেল ফ্রি`,
      splitDeliveryFull: freeAboveStr
        ? `মিক্সড অর্ডারে (রেডিমেড + টেইলারিং) অর্ডার সাবটোটাল ${freeAboveStr} বা তার বেশি হলে একসাথে (কম্বাইন্ড) এবং আলাদা (স্প্লিট)—উভয় ডেলিভারিই সম্পূর্ণ ফ্রি (৳০)। এর নিচে স্প্লিট ডেলিভারি বেছে নিলে প্রতিটি পার্সেলের জোন ফি আলাদাভাবে দেখানো হয়, তবে লোকাল ৩ কি.মি. জোনের মধ্যে নিজস্ব কাপড়ের টেইলারিং পার্সেল সবসময় ফ্রি (৳০)।`
        : `মিক্সড অর্ডারে একসাথে নিলে একবারই জোন ফি প্রযোজ্য। স্প্লিট ডেলিভারি বেছে নিলে প্রতিটি পার্সেলে জোন ফি (${ctgFeeStr}) প্রযোজ্য, তবে লোকাল ৩ কি.মি. জোনে নিজস্ব কাপড়ের পার্সেল সবসময় ফ্রি (৳০)।`,
    };
  }

  return {
    customAlterationShort: `Free ${altDays}-day doorstep alteration for custom tailoring orders only`,
    customAlterationFull: `For custom tailoring orders (both own-fabric and shop-fabric), we provide complimentary doorstep pickup and alteration within ${altDays} days of delivery. Free alteration applies to custom tailoring only and does not cover ready-made garments or accessories.`,
    readyMadeExchangeShort: `${altDays}-day size exchange if unworn with original tags`,
    readyMadeExchangeFull: `Ready-made garments and accessories are eligible for a size exchange within ${altDays} days of delivery provided the item is unworn, unwashed, and has all original tags attached.`,
    cancellationShort: 'Free cancellation before cutting (tailoring) or dispatch (ready-made)',
    cancellationFull:
      'Orders can be cancelled free of charge at any time before fabric cutting begins (for custom tailoring) or before dispatch (for ready-made items).',
    prepaidRefundShort: 'Prepaid refunds processed within 3–7 business days',
    prepaidRefundFull:
      'For cancelled orders with an online or manual advance payment, full refunds are processed back to the original payment method within 3–7 business days.',
    ownFabricLocalZoneShort: `Own-fabric tailoring inside our ${radiusKm}km local zone: FREE pickup & FREE delivery (৳0)`,
    ownFabricLocalZoneFull: `For own-fabric custom tailoring orders inside our ${radiusKm}km local service zone, both doorstep fabric pickup and finished garment delivery are FREE (৳0).`,
    splitDeliveryShort: freeAboveStr
      ? `Both combined & split delivery are FREE at ${freeAboveStr}+; in-radius own-fabric parcel is always FREE`
      : `Split delivery charges each eligible parcel by zone (${ctgFeeStr}); in-radius own-fabric parcel is always FREE`,
    splitDeliveryFull: freeAboveStr
      ? `For mixed orders (ready-made + tailoring) inside Chattogram District, BOTH combined and split delivery are FREE (৳0) when subtotal is ${freeAboveStr} or more. Below ${freeAboveStr}, split delivery charges each parcel by its zone fee (with in-radius own-fabric tailoring parcels always FREE ৳0), shown side-by-side before you choose.`
      : `For mixed orders inside Chattogram District, combined delivery charges a single zone fee while split delivery charges each eligible parcel by zone (${ctgFeeStr}), with in-radius own-fabric tailoring parcels always FREE (৳0).`,
  };
}
