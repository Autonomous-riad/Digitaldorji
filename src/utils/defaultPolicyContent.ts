import {
  buildDeliveryPolicyText,
  resolveEffectiveDeliveryConfig,
} from '../config/deliveryFees';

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
  const shopName = String(shopSettings?.shopName || '').trim() || 'Digital Dorji';
  const address =
    String(shopSettings?.address || '').trim() ||
    'Oxygen Mor, Bayazid Bostami Road, Chattogram';
  const hotline = String(shopSettings?.hotline || '').trim() || '+880 1700-824567';
  const whatsapp = String(shopSettings?.whatsappNumber || hotline).trim() || hotline;
  const email = String(shopSettings?.email || '').trim() || 'atelier@digitaldorji.com';
  const hoursEn =
    String(shopSettings?.businessHoursEn || '').trim() || 'Sat–Thu: 10:00 AM – 9:00 PM';
  const hoursBn =
    String(shopSettings?.businessHoursBn || '').trim() || 'শনি–বৃহঃ সকাল ১০টা – রাত ৯টা';

  const radiusKm = Number(shopSettings?.pickupServiceRadiusKm ?? 3);
  const deliveryConfig = resolveEffectiveDeliveryConfig(shopSettings);
  const localFee = deliveryConfig.tailoringPickupFee;
  const ctgFee = deliveryConfig.chattogramLocalFee;
  const dhakaFee = deliveryConfig.dhakaFee;
  const nationwideFee = deliveryConfig.outsideDhakaChattogramFee;
  const freeDeliveryAbove = deliveryConfig.freeDeliveryAbove;
  const standardDays = Number(shopSettings?.standardDays ?? 4);
  const alterationDays = Number(shopSettings?.alterationWindowDays ?? 7);
  const advancePercent = Number(shopSettings?.shopFabricAdvancePercent ?? 50);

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

  switch (pageKey) {
    case 'about':
      return {
        titleEn: `About ${f.shopName}`,
        titleBn: `${f.shopName} সম্পর্কে`,
        bodyEn: [
          `${f.shopName} brings experienced master tailors and modern online convenience together. Instead of making multiple crowded shop visits, you can order bespoke tailoring or ready-made outfits from home with doorstep pickup and delivery.`,
          `Our workshop is located at ${f.address}. Every custom garment is cut and stitched by skilled master tailors according to your saved digital measurements or sample garment, with standard turnaround in ${f.standardDays} days.`,
          `Within our ${f.radiusKm}km local service zone (${f.zoneListEn}), our rider handles fabric collection and doorstep delivery directly. We also ship nationwide across Bangladesh via trusted courier partners.`,
          `Every custom-tailored order includes a ${f.alterationDays}-day free alteration guarantee so you always get the right fit. For inquiries, call ${f.hotline} or visit us during business hours (${f.hoursEn}).`,
        ].join('\n\n'),
        bodyBn: [
          `${f.shopName} ঐতিহ্যবাহী দক্ষ কারিগরদের সেলাই ও আধুনিক অনলাইন সুবিধার একটি সমন্বিত সেবা। ভিড়ের মধ্যে বারবার দর্জির দোকানে না গিয়েই এখন বাসা থেকে কাস্টম টেইলারিং ও রেডিমেড পোশাক অর্ডার করতে পারবেন।`,
          `আমাদের প্রধান ওয়ার্কশপ ও শোরুমের ঠিকানা: ${f.address}। আপনার দেওয়া ডিজিটাল মাপ অথবা স্যাম্পল পোশাক অনুযায়ী অভিজ্ঞ মাস্টার টেইলররা প্রতিটি পোশাক যত্নসহকারে তৈরি করেন এবং সাধারণত ${toBanglaNumber(f.standardDays)} দিনে ডেলিভারি প্রস্তুত হয়।`,
          `আমাদের লোকাল ${toBanglaNumber(f.radiusKm)} কি.মি. সার্ভিস জোন (${f.zoneListBn})-এ নিজস্ব রাইডার দিয়ে কাপড় সংগ্রহ ও ডোরস্টেপ ডেলিভারি দেওয়া হয়, এবং সারাদেশে নির্ভরযোগ্য কুরিয়ারে ডেলিভারি করা হয়।`,
          `প্রতিটি কাস্টম টেইলারিং অর্ডারে থাকছে ${toBanglaNumber(f.alterationDays)} দিনের ফ্রি অলটারেশন নিশ্চয়তা। যেকোনো প্রয়োজনে কল করুন ${f.hotline} অথবা যোগাযোগ করুন (${f.hoursBn})।`,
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
          `5. ${shippingTextEn.tailoringPickupLabel}: ${shippingTextEn.tailoringPickupDesc} (${f.zoneListEn}).`,
          `6. Turnaround & Handover: Custom tailoring typically takes ${f.standardDays} days after fabric confirmation. Your fabric is tagged securely upon pickup, and live order updates are shared via your tracking page and WhatsApp (${f.whatsapp}).`,
        ].join('\n\n'),
        bodyBn: [
          `১. ${shippingTextBn.chattogramTitle}: ${shippingTextBn.chattogramDesc}`,
          `২. ${shippingTextBn.dhakaTitle}: ${shippingTextBn.dhakaDesc}`,
          `৩. ${shippingTextBn.outsideTitle}: ${shippingTextBn.outsideDesc}`,
          `৪. ${shippingTextBn.freeDeliveryLabel}: ${shippingTextBn.freeDeliveryDesc}`,
          `৫. ${shippingTextBn.tailoringPickupLabel}: ${shippingTextBn.tailoringPickupDesc} (${f.zoneListBn})।`,
          `৬. ডেলিভারি সময় ও নিরাপত্তা: কাপড় নিশ্চিত হওয়ার পর সাধারণত ${toBanglaNumber(f.standardDays)} দিনে কাস্টম পোশাক প্রস্তুত হয়। প্রতিটি ধাপের আপডেট অর্ডার ট্র্যাকিং পেজ ও হোয়াটসঅ্যাপে (${f.whatsapp}) জানানো হয়।`,
        ].join('\n\n'),
      };

    case 'refund':
      return {
        titleEn: 'Refund & Fit Alteration Policy',
        titleBn: 'রিফান্ড ও ফ্রি অলটারেশন নীতিমালা',
        bodyEn: [
          `1. ${f.alterationDays}-Day Free Alteration Guarantee: For custom tailoring orders, if you need fitting adjustments (tightening, loosening, sleeve, or length), request a free alteration within ${f.alterationDays} days of delivery from your Account or Order Tracking page. Ready-made garments and accessories are excluded.`,
          `2. Fabric Safety & Reimbursement: If an accidental cutting error or a major measurement deviation occurs in our workshop, ${f.shopName} will refund 100% of the stitching charge within 48 hours or compensate the verified fabric value.`,
          `3. Order Cancellation: Orders can be cancelled without penalty before fabric cutting begins. For online advance payments on cancelled orders prior to cutting, refunds are processed promptly via bKash/Nagad/original method.`,
          `4. Need Help? Contact our support team on WhatsApp at ${f.whatsapp} or hotline ${f.hotline} with your order number.`,
        ].join('\n\n'),
        bodyBn: [
          `১. ${toBanglaNumber(f.alterationDays)} দিনের ফ্রি অলটারেশন গ্যারান্টি: ডেলিভারিকৃত কাস্টম টেইলারিং পোশাকে মাপ বা ফিটিং সমন্বয়ের প্রয়োজন হলে ডেলিভারির ${toBanglaNumber(f.alterationDays)} দিনের মধ্যে আপনার অ্যাকাউন্ট বা অর্ডার ট্র্যাকিং পেজ থেকে সম্পূর্ণ ফ্রি অলটারেশন আবেদন করতে পারবেন। রেডিমেড ও অ্যাক্সেসরিজ এর আওতাভুক্ত নয়।`,
          `২. কাপড়ের সুরক্ষা ও ক্ষতিপূরণ: আমাদের ওয়ার্কশপে কাটিংয়ের কোনো অনাকাঙ্ক্ষিত ত্রুটি বা বড় মাপের অসঙ্গতি হলে ${f.shopName} ৪৮ ঘণ্টার মধ্যে ১০০% সেলাই চার্জ রিফান্ড অথবা কাপড়ের ন্যায্য ক্ষতিপূরণ প্রদান করবে।`,
          `৩. অর্ডার বাতিল: কাপড় কাটিং শুরু হওয়ার আগে যেকোনো অর্ডার বিনামূল্যে বাতিল করা যাবে এবং অগ্রিম পেমেন্ট থাকলে দ্রুত ফেরত দেওয়া হবে।`,
          `৪. যোগাযোগ: যেকোনো সহায়তার জন্য অর্ডার নম্বরসহ হোয়াটসঅ্যাপ (${f.whatsapp}) বা হটলাইনে (${f.hotline}) যোগাযোগ করুন।`,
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
          `৪. যোগাযোগ: আপনার অ্যাকাউন্ট বা সংরক্ষিত মাপ মুছে ফেলতে বা জানতে যোগাযোগ করুন—ইমেইল: ${f.email}, হটলাইন: ${f.hotline}, ঠিকানা: ${f.address}।`,
        ].join('\n\n'),
      };

    case 'terms':
      return {
        titleEn: 'Terms & Conditions',
        titleBn: 'ব্যবহারের শর্তাবলি',
        bodyEn: [
          `1. Tailoring & Ready-Made Orders: ${f.shopName} crafts custom garments based on customer-submitted measurements or verified sample garments, alongside ready-made apparel.`,
          `2. Fabric Custody & Measurements: When our rider collects your unstitched fabric, an order record is created immediately. Please ensure sufficient fabric length for your chosen garment style.`,
          `3. Delivery & Payments: Standard tailoring turnaround is ${f.standardDays} days from fabric receipt. For Shop-Fabric orders, a ${f.advancePercent}% online advance (or full online payment outside COD districts) confirms cutting. Eligible local orders support Cash on Delivery (COD) and online payment.`,
          `4. Modifications & Support: Orders may be modified or cancelled free of charge before cutting starts. For any questions, contact ${f.hotline} (${f.hoursEn}).`,
        ].join('\n\n'),
        bodyBn: [
          `১. কাস্টম টেইলারিং ও রেডিমেড সেবা: ${f.shopName} গ্রাহকের প্রদত্ত ডিজিটাল মাপ বা স্যাম্পল পোশাক অনুযায়ী কাস্টম পোশাক সেলাই এবং রেডিমেড পোশাক সরবরাহ করে।`,
          `২. কাপড় সংগ্রহ ও দায়িত্ব: আমাদের রাইডার কাপড় সংগ্রহ করার সাথে সাথে অর্ডার রেকর্ড তৈরি হয়। পোশাকের ধরন অনুযায়ী পর্যাপ্ত গজ কাপড় নিশ্চিত করা গ্রাহকের দায়িত্ব এবং ওয়ার্কশপে থাকাকালীন কাপড়ের সুরক্ষা আমাদের।`,
          `৩. ডেলিভারি ও পেমেন্ট: কাপড় পাওয়ার পর সাধারণত ${toBanglaNumber(f.standardDays)} দিনে স্ট্যান্ডার্ড ডেলিভারি সম্পন্ন হয়। শপ ফ্যাব্রিক অর্ডারে ${toBanglaNumber(f.advancePercent)}% অগ্রিম অনলাইন পেমেন্টে কাটিং নিশ্চিত হয়। নির্ধারিত জেলায় ক্যাশ অন ডেলিভারি (COD) ও অনলাইন পেমেন্ট চালু রয়েছে।`,
          `৪. পরিবর্তন ও সহায়তা: কাটিং শুরু হওয়ার আগে অর্ডার পরিবর্তন বা বাতিল করা যাবে। যেকোনো প্রয়োজনে কল করুন ${f.hotline} (${f.hoursBn})।`,
        ].join('\n\n'),
      };
  }
}
