import {
  buildDeliveryPolicyText,
  resolveEffectiveDeliveryConfig,
} from '../config/deliveryFees';
import { resolveShopContact } from '../config/contactInfo';
import { buildUnifiedStorePolicies } from '../config/storePolicies';
import { resolveShopFabricAdvanceConfig } from './shopFabricAdvance';

export type PolicyPageKey = 'about' | 'shipping' | 'refund' | 'privacy' | 'terms';

export interface PolicyDraftFields {
  titleEn: string;
  titleBn: string;
  bodyEn: string;
  bodyBn: string;
}

const BN_DIGITS = ['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯'];

export function toBanglaNumber(num: number | string): string {
  return String(num).replace(/\d/g, (d) => BN_DIGITS[Number(d)] ?? d);
}

export function extractLivePolicyFacts(shopSettings: any) {
  const contact = resolveShopContact(shopSettings);
  const shopName = contact.shopName;
  const address = contact.inlineAddressEn;
  const addressBn = contact.inlineAddressBn;
  const hotline = contact.phoneDisplay;
  const whatsapp = contact.whatsappDisplay;
  const email = contact.email;
  const hoursEn = contact.hoursEn;
  const hoursBn = contact.hoursBn;

  const radiusKm = Number(shopSettings?.pickupServiceRadiusKm ?? 3);
  const deliveryConfig = resolveEffectiveDeliveryConfig(shopSettings);
  const localFee = deliveryConfig.tailoringPickupFee;
  const ctgFee = deliveryConfig.chattogramLocalFee;
  const dhakaFee = deliveryConfig.dhakaFee;
  const nationwideFee = deliveryConfig.outsideDhakaChattogramFee;
  const freeDeliveryAbove = deliveryConfig.freeDeliveryAbove;
  const standardDays = Number(shopSettings?.standardDays ?? 4);
  const alterationDays = Number(shopSettings?.alterationWindowDays ?? 7);
  const shopFabricAdvance = resolveShopFabricAdvanceConfig(shopSettings);
  const advancePercent = shopFabricAdvance.percent;

  let shopFabricAdvanceSentenceEn = `For Shop-Fabric orders, a ${advancePercent}% advance (or full online payment outside COD districts) confirms cutting.`;
  let shopFabricAdvanceSentenceBn = `শপ ফ্যাব্রিক অর্ডারে ${toBanglaNumber(advancePercent)}% অগ্রিম পেমেন্টে কাটিং নিশ্চিত হয়।`;

  if (
    !shopFabricAdvance.enabled ||
    (shopFabricAdvance.mode === 'percentage' && shopFabricAdvance.percent === 0) ||
    (shopFabricAdvance.mode === 'fixed' && shopFabricAdvance.fixedAmount === 0)
  ) {
    shopFabricAdvanceSentenceEn =
      'Shop-Fabric orders are eligible for Cash on Delivery in COD-enabled districts (or full online payment outside COD districts).';
    shopFabricAdvanceSentenceBn =
      'COD সচল জেলায় শপ ফ্যাব্রিক অর্ডারে ক্যাশ অন ডেলিভারি প্রযোজ্য (COD-বহির্ভূত জেলায় সম্পূর্ণ অনলাইন পেমেন্ট)।';
  } else if (shopFabricAdvance.mode === 'fixed') {
    const fixedAmtStr = Math.round(shopFabricAdvance.fixedAmount).toLocaleString('en-US');
    shopFabricAdvanceSentenceEn = `For Shop-Fabric orders, a ৳${fixedAmtStr} fixed advance (or full online payment outside COD districts) confirms cutting.`;
    shopFabricAdvanceSentenceBn = `শপ ফ্যাব্রিক অর্ডারে ৳${toBanglaNumber(fixedAmtStr)} নির্দিষ্ট অগ্রিম পেমেন্টে কাটিং নিশ্চিত হয়।`;
  } else if (shopFabricAdvance.mode === 'delivery_charge') {
    shopFabricAdvanceSentenceEn =
      'For Shop-Fabric orders, paying the delivery charge online as an advance (or full online payment outside COD districts) confirms cutting.';
    shopFabricAdvanceSentenceBn =
      'শপ ফ্যাব্রিক অর্ডারে ডেলিভারি চার্জ অনলাইনে অগ্রিম পরিশোধে কাটিং নিশ্চিত হয়।';
  }

  const enabledZones: Array<{ nameEn?: string; nameBn?: string; enabled?: boolean }> = Array.isArray(
    shopSettings?.freePickupZones
  )
    ? shopSettings.freePickupZones.filter((z: any) => z && z.enabled !== false)
    : [];

  const zoneListEn =
    enabledZones.length > 0
      ? enabledZones.map((z) => z.nameEn || z.nameBn).filter(Boolean).join(', ')
      : 'Oxygen Mor, Bayazid Bostami, Kulgaon, Shershah, Aturar Depo, Polytechnic, Baluchora';
  const zoneListBn =
    enabledZones.length > 0
      ? enabledZones.map((z) => z.nameBn || z.nameEn).filter(Boolean).join(', ')
      : 'অক্সিজেন মোড়, বায়েজিদ বোস্তামী, কুলগাঁও, শেরশাহ, আতুরার ডিপো, পলিটেকনিক, বালুছড়া';

  return {
    shopName,
    address,
    addressBn,
    contact,
    hotline,
    whatsapp,
    email,
    hoursEn,
    hoursBn,
    radiusKm,
    deliveryConfig,
    localFee,
    ctgFee,
    dhakaFee,
    nationwideFee,
    freeDeliveryAbove,
    standardDays,
    alterationDays,
    advancePercent,
    shopFabricAdvanceSentenceEn,
    shopFabricAdvanceSentenceBn,
    zoneListEn,
    zoneListBn,
  };
}

export function buildDefaultPolicyContent(
  pageKey: PolicyPageKey,
  shopSettings: any
): PolicyDraftFields {
  const f = extractLivePolicyFacts(shopSettings);
  const shippingTextEn = buildDeliveryPolicyText('en', f.deliveryConfig, {
    radiusKm: f.radiusKm,
    zoneListEn: f.zoneListEn,
    zoneListBn: f.zoneListBn,
  });
  const shippingTextBn = buildDeliveryPolicyText('bn', f.deliveryConfig, {
    radiusKm: f.radiusKm,
    zoneListEn: f.zoneListEn,
    zoneListBn: f.zoneListBn,
  });
  const unifiedEn = buildUnifiedStorePolicies('en', f.deliveryConfig, {
    radiusKm: f.radiusKm,
    alterationDays: f.alterationDays,
  });
  const unifiedBn = buildUnifiedStorePolicies('bn', f.deliveryConfig, {
    radiusKm: f.radiusKm,
    alterationDays: f.alterationDays,
  });

  switch (pageKey) {
    case 'about':
      return {
        titleEn: `About ${f.shopName}`,
        titleBn: `${f.shopName} সম্পর্কে`,
        bodyEn: [
          `${f.shopName} brings experienced master tailors and modern online convenience together. Instead of making multiple crowded shop visits, you can order bespoke tailoring or ready-made outfits from home with doorstep pickup and delivery.`,
          `Our workshop is located at ${f.address}. Every custom garment is cut and stitched by skilled master tailors according to your saved digital measurements or sample garment, with standard turnaround in ${f.standardDays} days.`,
          `${unifiedEn.ownFabricLocalZoneFull} (${f.zoneListEn}). We also ship nationwide across Bangladesh via trusted courier partners.`,
          `${unifiedEn.customAlterationFull} ${unifiedEn.readyMadeExchangeFull} For inquiries, call ${f.hotline} or visit us during business hours (${f.hoursEn}).`,
        ].join('\n\n'),
        bodyBn: [
          `${f.shopName} ঐতিহ্যবাহী দক্ষ কারিগরদের সেলাই ও আধুনিক অনলাইন সুবিধার একটি সমন্বিত সেবা। ভিড়ের মধ্যে বারবার দর্জির দোকানে না গিয়েই এখন বাসা থেকে কাস্টম টেইলারিং ও রেডিমেড পোশাক অর্ডার করতে পারবেন।`,
          `আমাদের ঠিকানা: ${f.addressBn}। আপনার দেওয়া ডিজিটাল মাপ অথবা স্যাম্পল পোশাক অনুযায়ী অভিজ্ঞ মাস্টার টেইলররা প্রতিটি পোশাক যত্নসহকারে তৈরি করেন এবং সাধারণত ${toBanglaNumber(f.standardDays)} দিনে ডেলিভারি প্রস্তুত হয়।`,
          `${unifiedBn.ownFabricLocalZoneFull} (${f.zoneListBn})। পাশাপাশি সারাদেশে নির্ভরযোগ্য কুরিয়ারে ডেলিভারি করা হয়।`,
          `${unifiedBn.customAlterationFull} ${unifiedBn.readyMadeExchangeFull} যেকোনো প্রয়োজনে কল করুন ${f.hotline} অথবা যোগাযোগ করুন (${f.hoursBn})।`,
        ].join('\n\n'),
      };

    case 'shipping':
      return {
        titleEn: 'Shipping & Doorstep Logistics Policy',
        titleBn: 'ডেলিভারি ও কাপড় সংগ্রহ নীতিমালা',
        bodyEn: [
          `1. ${shippingTextEn.chattogramTitle}: ${shippingTextEn.chattogramDesc}`,
          `2. ${shippingTextEn.dhakaTitle}: ${shippingTextEn.dhakaDesc}`,
          `3. ${shippingTextEn.outsideTitle}: ${shippingTextEn.outsideDesc}`,
          `4. ${shippingTextEn.freeDeliveryLabel}: ${shippingTextEn.freeDeliveryDesc}`,
          `5. ${shippingTextEn.tailoringPickupLabel}: ${unifiedEn.ownFabricLocalZoneFull} (${f.zoneListEn}).`,
          `6. Mixed & Split Delivery: ${unifiedEn.splitDeliveryFull}`,
          `7. Turnaround & Handover: Custom tailoring typically takes ${f.standardDays} days after fabric confirmation. Your fabric is tagged securely upon pickup, and live order updates are shared via your tracking page and WhatsApp (${f.whatsapp}).`,
        ].join('\n\n'),
        bodyBn: [
          `১. ${shippingTextBn.chattogramTitle}: ${shippingTextBn.chattogramDesc}`,
          `২. ${shippingTextBn.dhakaTitle}: ${shippingTextBn.dhakaDesc}`,
          `৩. ${shippingTextBn.outsideTitle}: ${shippingTextBn.outsideDesc}`,
          `৪. ${shippingTextBn.freeDeliveryLabel}: ${shippingTextBn.freeDeliveryDesc}`,
          `৫. ${shippingTextBn.tailoringPickupLabel}: ${unifiedBn.ownFabricLocalZoneFull} (${f.zoneListBn})।`,
          `৬. মিক্সড ও স্প্লিট ডেলিভারি: ${unifiedBn.splitDeliveryFull}`,
          `৭. ডেলিভারি সময় ও নিরাপত্তা: কাপড় নিশ্চিত হওয়ার পর সাধারণত ${toBanglaNumber(f.standardDays)} দিনে কাস্টম পোশাক প্রস্তুত হয়। প্রতিটি ধাপের আপডেট অর্ডার ট্র্যাকিং পেজ ও হোয়াটসঅ্যাপে (${f.whatsapp}) জানানো হয়।`,
        ].join('\n\n'),
      };

    case 'refund':
      return {
        titleEn: 'Alteration, Exchange, Cancellation & Refund Policy',
        titleBn: 'অলটারেশন, এক্সচেঞ্জ, বাতিল ও রিফান্ড নীতিমালা',
        bodyEn: [
          `1. Custom Tailoring (${f.alterationDays}-Day Free Doorstep Alteration): ${unifiedEn.customAlterationFull}`,
          `2. Ready-Made & Accessories (${f.alterationDays}-Day Size Exchange): ${unifiedEn.readyMadeExchangeFull}`,
          `3. Order Cancellation: ${unifiedEn.cancellationFull}`,
          `4. Prepaid Refunds: ${unifiedEn.prepaidRefundFull}`,
          `5. Need Help? Contact our support team on WhatsApp at ${f.whatsapp} or hotline ${f.hotline} with your order number.`,
        ].join('\n\n'),
        bodyBn: [
          `১. কাস্টম টেইলারিং (${toBanglaNumber(f.alterationDays)} দিনের ফ্রি ডোরস্টেপ অলটারেশন): ${unifiedBn.customAlterationFull}`,
          `২. রেডিমেড ও অ্যাক্সেসরিজ (${toBanglaNumber(f.alterationDays)} দিনের সাইজ এক্সচেঞ্জ): ${unifiedBn.readyMadeExchangeFull}`,
          `৩. অর্ডার বাতিল: ${unifiedBn.cancellationFull}`,
          `৪. অগ্রিম পেমেন্ট রিফান্ড: ${unifiedBn.prepaidRefundFull}`,
          `৫. যোগাযোগ: যেকোনো সহায়তার জন্য অর্ডার নম্বরসহ হোয়াটসঅ্যাপ (${f.whatsapp}) বা হটলাইনে (${f.hotline}) যোগাযোগ করুন।`,
        ].join('\n\n'),
      };

    case 'privacy':
      return {
        titleEn: 'Privacy Policy',
        titleBn: 'গোপনীয়তা নীতিমালা',
        bodyEn: [
          `1. Overview: ${f.shopName} respects your privacy and protects your personal contact details, saved measurement profiles, and delivery addresses.`,
          `2. Information We Collect: We collect only the details needed to fulfill your orders — your name, phone number, optional email, tailoring measurements, delivery address, and payment transaction references (we never store card PINs, CVV, or mobile wallet PINs).`,
          `3. How We Use Your Data: Your information is used strictly for garment crafting, rider pickup/delivery coordination, order updates, and customer support. We never sell or rent customer data to third parties.`,
          `4. Contact Privacy Desk: To update, export, or delete your account and saved measurements, reach out to ${f.shopName} at ${f.email}, call ${f.hotline}, or visit ${f.address}.`,
        ].join('\n\n'),
        bodyBn: [
          `১. ভূমিকা: ${f.shopName} আপনার ব্যক্তিগত তথ্যের গোপনীয়তাকে সর্বোচ্চ গুরুত্ব দেয় এবং আপনার যোগাযোগের তথ্য, সেভ করা শারীরিক মাপ ও ঠিকানার নিরাপত্তা নিশ্চিত করে।`,
          `২. যে তথ্য আমরা সংগ্রহ করি: অর্ডার সম্পন্ন করার জন্য কেবল প্রয়োজনীয় তথ্য—নাম, মোবাইল নম্বর, ঐচ্ছিক ইমেইল, পোশাকের মাপ, ডেলিভারি ঠিকানা এবং পেমেন্ট ট্রানজ্যাকশন আইডি সংরক্ষণ করা হয়। আমরা কখনো কার্ডের সিভিভি বা বিকাশ/নগদ পিন সংরক্ষণ করি না।`,
          `৩. তথ্যের ব্যবহার: আপনার তথ্য শুধুমাত্র পোশাক সেলাই, রাইডার পিকআপ-ডেলিভারি সমন্বয় ও অর্ডার আপডেট জানানোর কাজে ব্যবহৃত হয়। কোনো তৃতীয় পক্ষের কাছে গ্রাহকের তথ্য বিক্রি বা শেয়ার করা হয় না।`,
          `৪. যোগাযোগ: আপনার অ্যাকাউন্ট বা সংরক্ষিত মাপ মুছে ফেলতে বা জানতে যোগাযোগ করুন—ইমেইল: ${f.email}, হটলাইন: ${f.hotline}, ঠিকানা: ${f.addressBn}।`,
        ].join('\n\n'),
      };

    case 'terms':
      return {
        titleEn: 'Terms & Conditions',
        titleBn: 'ব্যবহারের শর্তাবলি',
        bodyEn: [
          `1. Tailoring & Ready-Made Orders: ${f.shopName} crafts custom garments based on customer-submitted measurements or verified sample garments, alongside ready-made apparel.`,
          `2. Fabric Custody & Measurements: When our rider collects your unstitched fabric, an order record is created immediately. Please ensure sufficient fabric length for your chosen garment style.`,
          `3. Delivery & Payments: Standard tailoring turnaround is ${f.standardDays} days from fabric receipt. ${unifiedEn.ownFabricLocalZoneFull} ${f.shopFabricAdvanceSentenceEn}`,
          `4. Cancellation, Exchange, Alteration & Refunds: ${unifiedEn.cancellationFull} ${unifiedEn.prepaidRefundFull} ${unifiedEn.customAlterationShort}. ${unifiedEn.readyMadeExchangeShort}. For any questions, contact ${f.hotline} (${f.hoursEn}).`,
        ].join('\n\n'),
        bodyBn: [
          `১. কাস্টম টেইলারিং ও রেডিমেড সেবা: ${f.shopName} গ্রাহকের প্রদত্ত ডিজিটাল মাপ বা স্যাম্পল পোশাক অনুযায়ী কাস্টম পোশাক সেলাই এবং রেডিমেড পোশাক সরবরাহ করে।`,
          `২. কাপড় সংগ্রহ ও দায়িত্ব: আমাদের রাইডার কাপড় সংগ্রহ করার সাথে সাথে অর্ডার রেকর্ড তৈরি হয়। পোশাকের ধরন অনুযায়ী পর্যাপ্ত গজ কাপড় নিশ্চিত করা গ্রাহকের দায়িত্ব এবং ওয়ার্কশপে থাকাকালীন কাপড়ের সুরক্ষা আমাদের।`,
          `৩. ডেলিভারি ও পেমেন্ট: কাপড় পাওয়ার পর সাধারণত ${toBanglaNumber(f.standardDays)} দিনে স্ট্যান্ডার্ড ডেলিভারি সম্পন্ন হয়। ${unifiedBn.ownFabricLocalZoneFull} ${f.shopFabricAdvanceSentenceBn}`,
          `৪. বাতিল, এক্সচেঞ্জ, অলটারেশন ও রিফান্ড: ${unifiedBn.cancellationFull} ${unifiedBn.prepaidRefundFull} ${unifiedBn.customAlterationShort}। ${unifiedBn.readyMadeExchangeShort}। যেকোনো প্রয়োজনে কল করুন ${f.hotline} (${f.hoursBn})।`,
        ].join('\n\n'),
      };
  }
}
