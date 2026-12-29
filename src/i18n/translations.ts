import { toBengaliNumerals } from '../utils/currency';

export type SupportedLang = 'en' | 'bn';

export interface BilingualEntry {
  en: string;
  bn: string;
}

/**
 * Centralized UI translation dictionary for storefront controls, aria-labels,
 * cart/checkout summaries, error fallbacks, navigation, and customer-facing copy.
 */
export const UI_TRANSLATIONS = {
  // Common controls & accessibility labels
  'common.closeModal': { en: 'Close dialog', bn: 'বন্ধ করুন' },
  'common.dismissError': { en: 'Dismiss message', bn: 'বার্তা বন্ধ করুন' },
  'common.clearSearch': { en: 'Clear search', bn: 'অনুসন্ধান মুছুন' },
  'common.toggleFilters': { en: 'Toggle filter options', bn: 'ফিল্টার অপশন দেখুন বা লুকান' },
  'common.reload': { en: 'Reload Page', bn: 'পৃষ্ঠা রিলোড করুন' },
  'common.backHome': { en: 'Back to Home', bn: 'হোমে ফিরে যান' },

  // Navigation & mobile resume bar
  'nav.mobileNavigation': { en: 'Mobile navigation', bn: 'মোবাইল নেভিগেশন' },
  'resumeBar.continueOrder': { en: 'Continue order', bn: 'অর্ডার চালিয়ে যান' },
  'resumeBar.resume': { en: 'Resume', bn: 'চালিয়ে যান' },
  'resumeBar.dismiss': { en: 'Dismiss continue order bar', bn: 'অর্ডার চালিয়ে যাওয়ার বার বন্ধ করুন' },

  // Catalog filters & aria-labels
  'catalog.filterByGender': { en: 'Filter garments by gender', bn: 'লিঙ্গ অনুসারে পোশাক ফিল্টার' },
  'catalog.allGarments': { en: 'All garments', bn: 'সব পোশাক' },
  'catalog.menGarments': { en: "Men's garments", bn: 'পুরুষদের পোশাক' },
  'catalog.womenGarments': { en: "Women's garments", bn: 'মহিলাদের পোশাক' },
  'catalog.kidsGarments': { en: "Kids' garments", bn: 'ছোটদের পোশাক' },
  'catalog.searchFabrics': { en: 'Search fabrics', bn: 'কাপড় অনুসন্ধান করুন' },
  'catalog.filterFabricMaterial': { en: 'Filter by fabric material', bn: 'কাপড়ের উপাদান অনুযায়ী ফিল্টার' },
  'catalog.filterColorPrefix': { en: 'Filter by color', bn: 'রঙ ফিল্টার' },
  'catalog.filterReadyMadeCategory': { en: 'Filter clothing categories', bn: 'পোশাক ক্যাটাগরি ফিল্টার' },
  'catalog.loadError': {
    en: 'We could not load the products right now. Please try again.',
    bn: 'এই মুহূর্তে পণ্য তালিকা লোড করা যাচ্ছে না। অনুগ্রহ করে আবার চেষ্টা করুন।',
  },
  'catalog.noKidsFabricsTitle': {
    en: 'No kids fabrics available yet',
    bn: 'ছোটদের জন্য এখনো কাপড় যুক্ত হয়নি',
  },
  'catalog.noKidsFabricsDesc': {
    en: 'Kids fabrics are being curated right now. Browse All fabrics or check back soon.',
    bn: 'ছোটদের জন্য কাপড় শীঘ্রই যুক্ত হবে। আপাতত সব কাপড় দেখুন অথবা পরে আবার ভিজিট করুন।',
  },

  // ItemCard & ProductCard accessibility / metadata
  'card.bespokeTailoringSuffix': { en: 'Bespoke Tailoring', bn: 'কাস্টম সেলাই' },
  'card.fabricSwatchSuffix': { en: 'Fabric Swatch', bn: 'কাপড়ের স্যাম্পল' },
  'card.inspectFabricSuffix': { en: 'view fabric details', bn: 'কাপড়ের বিবরণ দেখুন' },
  'card.startTailoringSuffix': { en: 'start tailoring order', bn: 'সেলাই অর্ডার শুরু করুন' },
  'card.soldOutSuffix': { en: 'is sold out', bn: 'স্টক শেষ' },
  'card.addToCartPrefix': { en: 'Add', bn: 'কার্টে যোগ করুন:' },
  'card.addToCartSuffix': { en: 'to cart', bn: '' },
  'card.buyPrefix': { en: 'Buy', bn: 'কিনুন:' },
  'card.fabricTextureSuffix': { en: 'Fabric Texture', bn: 'কাপড়ের টেক্সচার' },

  // Measurement units
  'unit.cm': { en: 'CM', bn: 'সেমি' },
  'unit.inch': { en: 'Inch', bn: 'ইঞ্চি' },
  'unit.gsm': { en: 'GSM', bn: 'জিএসএম' },
  'unit.gaz': { en: 'Gaz', bn: 'গজ' },

  // Cart Drawer & Checkout shared totals
  'cart.subtotal': { en: 'Subtotal', bn: 'সাবটোটাল' },
  'cart.deliveryCharge': { en: 'Delivery charge', bn: 'ডেলিভারি চার্জ' },
  'cart.total': { en: 'Total', bn: 'মোট' },
  'cart.freeDelivery': { en: 'FREE (৳0)', bn: 'ফ্রি (৳০)' },
  'cart.calculatedAtCheckout': { en: 'Calculated at checkout', bn: 'চেকআউটে হিসাব হবে' },
  'cart.exclDeliveryNote': { en: 'Before delivery', bn: 'ডেলিভারি ছাড়া' },
  'cart.freeDeliveryUnlocked': {
    en: 'You unlocked FREE delivery!',
    bn: 'আপনি ফ্রি ডেলিভারি পেয়েছেন!',
  },
  'cart.proceedToCheckout': { en: 'Proceed to Checkout', bn: 'চেকআউটে এগিয়ে যান' },

  // Pickup & delivery customer-friendly labels
  'pickup.insideLocalPickupArea': {
    en: 'Inside Local Pickup Area',
    bn: 'লোকাল পিকআপ এরিয়ার ভেতরে',
  },
  'pickup.insideLocalDeliveryArea': {
    en: 'Inside Local Delivery Area',
    bn: 'লোকাল ডেলিভারি এরিয়ার ভেতরে',
  },

  // Error boundary & page status fallbacks
  'error.newUpdateTitle': { en: 'New Update Available', bn: 'নতুন আপডেট পাওয়া গেছে' },
  'error.genericTitle': { en: 'Something Went Wrong', bn: 'কিছু একটা সমস্যা হয়েছে' },
  'error.newUpdateDesc': {
    en: 'A newer version of the page is ready. Please reload to continue smoothly.',
    bn: 'পৃষ্ঠাটির নতুন সংস্করণ চালু হয়েছে। স্বাভাবিকভাবে ব্যবহার করতে অনুগ্রহ করে রিলোড দিন।',
  },
  'error.genericDesc': {
    en: 'Sorry, this page could not be displayed right now. Reload the page or return to Home.',
    bn: 'দুঃখিত, এই পৃষ্ঠাটি প্রদর্শনে সাময়িক ত্রুটি হয়েছে। অনুগ্রহ করে রিলোড দিন অথবা হোমে ফিরে যান।',
  },
  'seo.orderConfirmed': {
    en: 'Order Confirmed | Digital Dorji',
    bn: 'অর্ডার কনফার্মেশন | ডিজিটাল দর্জি',
  },
  'seo.paymentFailed': {
    en: 'Payment Failed | Digital Dorji',
    bn: 'পেমেন্ট ব্যর্থ হয়েছে | ডিজিটাল দর্জি',
  },
  'seo.notFoundTitle': {
    en: 'Page Not Found (404) | Digital Dorji',
    bn: 'পাতাটি পাওয়া যায়নি (৪০৪) | ডিজিটাল দর্জি',
  },
  'seo.notFoundDesc': {
    en: 'The page you are looking for does not exist or may have been moved. Return to Digital Dorji Home or browse our Tailoring Catalog.',
    bn: 'আপনি যে পাতাটি খুঁজছেন তা পাওয়া যায়নি অথবা সরিয়ে নেওয়া হয়েছে। ডিজিটাল দর্জির হোম পেজে ফিরে যান অথবা টেইলরিং ক্যাটালগ দেখুন।',
  },
  'notFound.code': {
    en: '404',
    bn: '৪০৪',
  },
  'notFound.badge': {
    en: 'Error 404',
    bn: 'ত্রুটি ৪০৪',
  },
  'notFound.title': {
    en: 'Page Not Found',
    bn: 'পাতাটি পাওয়া যায়নি',
  },
  'notFound.description': {
    en: 'Sorry, the page you are looking for does not exist or may have been moved. You can head back home or explore our custom tailoring catalog.',
    bn: 'দুঃখিত, আপনি যে পাতাটি খুঁজছেন তা পাওয়া যায়নি অথবা সরিয়ে নেওয়া হয়েছে। আপনি হোম পেজে ফিরে যেতে পারেন অথবা আমাদের কাস্টম টেইলরিং ক্যাটালগ দেখতে পারেন।',
  },
  'notFound.goHome': {
    en: 'Go to Home',
    bn: 'হোমে ফিরে যান',
  },
  'notFound.tailoringCatalog': {
    en: 'Tailoring Catalog',
    bn: 'টেইলরিং ক্যাটালগ',
  },
  'notFound.goBack': {
    en: 'Go Back',
    bn: 'আগের পাতায় যান',
  },
  'map.searchLimitedNotice': {
    en: 'Map search is temporarily limited. You can still drag the map, use GPS, or pick your District and Thana.',
    bn: 'ম্যাপ সার্চ সাময়িকভাবে সীমিত রয়েছে। আপনি এখনো ম্যাপ সরিয়ে, জিপিএস ব্যবহার করে অথবা জেলা ও থানা বেছে ঠিকানা দিতে পারবেন।',
  },
} as const satisfies Record<string, BilingualEntry>;

export type TranslationKey = keyof typeof UI_TRANSLATIONS;

export function tr(lang: SupportedLang, key: TranslationKey): string {
  const entry = UI_TRANSLATIONS[key];
  return lang === 'bn' ? entry.bn : entry.en;
}

/**
 * Safely reads the user's saved language preference outside TailorProvider
 * (e.g. inside ErrorBoundary or top-level App banners).
 */
export function getSavedLanguage(): SupportedLang {
  try {
    if (typeof document !== 'undefined') {
      const match = document.cookie.match(/(?:^|;\s*)digital_dorji_lang=(en|bn)(?:;|$)/);
      if (match && (match[1] === 'en' || match[1] === 'bn')) {
        return match[1];
      }
    }
    if (typeof window !== 'undefined' && window.localStorage) {
      const stored = window.localStorage.getItem('digital_dorji_lang');
      if (stored === 'en' || stored === 'bn') {
        return stored;
      }
    }
  } catch {
    // ignore storage/cookie read failures
  }
  return 'bn';
}

const FABRIC_DESCRIPTOR_BN_MAP: Array<[RegExp, string]> = [
  [/\bEgyptian Giza Cotton\b/gi, 'মিশরীয় গিজা কটন'],
  [/\bEgyptian Cotton\b/gi, 'মিশরীয় কটন'],
  [/\bOrganic Cotton\b/gi, 'অর্গানিক কটন'],
  [/\bCombed Cotton\b/gi, 'কম্বড কটন'],
  [/\bPure Cotton\b/gi, 'খাঁটি কটন'],
  [/\bMercerized Cotton\b/gi, 'মার্সারাইজড কটন'],
  [/\bPima Cotton\b/gi, 'পিমা কটন'],
  [/\bCotton Blend\b/gi, 'কটন ব্লেন্ড'],
  [/\bCotton Voile\b/gi, 'কটন ভয়েল'],
  [/\bCotton Lawn\b/gi, 'কটন লন'],
  [/\bCotton Poplin\b/gi, 'কটন পপলিন'],
  [/\bCotton Twill\b/gi, 'কটন টুইল'],
  [/\bCotton Linen\b/gi, 'কটন লিনেন'],
  [/\bBelgian Linen\b/gi, 'বেলজিয়ান লিনেন'],
  [/\bIrish Linen\b/gi, 'আইরিশ লিনেন'],
  [/\bPure Linen\b/gi, 'খাঁটি লিনেন'],
  [/\bLinen Blend\b/gi, 'লিনেন ব্লেন্ড'],
  [/\bMulberry Silk\b/gi, 'মালবেরি সিল্ক'],
  [/\bRajshahi Silk\b/gi, 'রাজশাহী সিল্ক'],
  [/\bTussar Silk\b/gi, 'তসর সিল্ক'],
  [/\bRaw Silk\b/gi, 'র সিল্ক'],
  [/\bArt Silk\b/gi, 'আর্ট সিল্ক'],
  [/\bPure Silk\b/gi, 'খাঁটি সিল্ক'],
  [/\bSilk Blend\b/gi, 'সিল্ক ব্লেন্ড'],
  [/\bDhakai Jamdani\b/gi, 'ঢাকাই জামদানি'],
  [/\bHalf Silk\b/gi, 'হাফ সিল্ক'],
  [/\bMerino Wool\b/gi, 'মেরিনো উল'],
  [/\bSuper\s*(\d+s?)\s*Wool\b/gi, 'সুপার $1 উল'],
  [/\bWool Blend\b/gi, 'উল ব্লেন্ড'],
  [/\bPure Wool\b/gi, 'খাঁটি উল'],
  [/\bViscose Blend\b/gi, 'ভিসকস ব্লেন্ড'],
  [/\bSoft Viscose\b/gi, 'সফট ভিসকস'],
  [/\bJamdani\b/gi, 'জামদানি'],
  [/\bMuslin\b/gi, 'মসলিন'],
  [/\bKatan\b/gi, 'কাতান'],
  [/\bKhadi\b/gi, 'খাদি'],
  [/\bGeorgette\b/gi, 'জর্জেট'],
  [/\bChiffon\b/gi, 'শিফন'],
  [/\bOrganza\b/gi, 'অরগাঞ্জা'],
  [/\bVelvet\b/gi, 'ভেলভেট'],
  [/\bSatin\b/gi, 'সাটিন'],
  [/\bCrepe\b/gi, 'ক্রেপ'],
  [/\bDenim\b/gi, 'ডেনিম'],
  [/\bTwill\b/gi, 'টুইল'],
  [/\bPoplin\b/gi, 'পপলিন'],
  [/\bOxford\b/gi, 'অক্সফোর্ড'],
  [/\bFlannel\b/gi, 'ফ্লানেল'],
  [/\bTweed\b/gi, 'টুইড'],
  [/\bCashmere\b/gi, 'কাশ্মীরি উল'],
  [/\bRayon\b/gi, 'রেয়ন'],
  [/\bViscose\b/gi, 'ভিসকস'],
  [/\bPolyester\b/gi, 'পলিয়েস্টার'],
  [/\bSpandex\b/gi, 'স্প্যানডেক্স'],
  [/\bElastane\b/gi, 'ইলাস্টেন'],
  [/\bNylon\b/gi, 'নাইলন'],
  [/\bLinen\b/gi, 'লিনেন'],
  [/\bCotton\b/gi, 'কটন'],
  [/\bSilk\b/gi, 'সিল্ক'],
  [/\bWool\b/gi, 'উল'],
  [/\bLawn\b/gi, 'লন'],
  [/\bHandloom\b/gi, 'তাঁত'],
  [/\b2-Ply\b/gi, '২-প্লাই'],
  [/\bTwo-Ply\b/gi, '২-প্লাই'],
  [/\bSingle-Ply\b/gi, 'সিঙ্গেল-প্লাই'],
  [/\bSingle Ply\b/gi, 'সিঙ্গেল-প্লাই'],
  [/\bDouble-Ply\b/gi, 'ডাবল-প্লাই'],
  [/\bYarn\b/gi, 'সুতা'],
  [/\bBlend\b/gi, 'ব্লেন্ড'],
  [/\bPure\b/gi, 'খাঁটি'],
  [/\bFine\b/gi, 'মিহি'],
  [/\bPremium\b/gi, 'প্রিমিয়াম'],
  [/\bImported\b/gi, 'ইমপোর্টেড'],
  [/\bGSM\b/gi, 'জিএসএম'],
  [/\bGaz\b/gi, 'গজ'],
];

/**
 * Translates common technical fabric/material descriptors (e.g., "100% Egyptian Giza Cotton",
 * "140 GSM", "2-Ply 100s") into natural Bengali when `lang === 'bn'`.
 */
export function translateFabricDescriptor(text: string | undefined | null, lang: SupportedLang): string {
  const clean = (text || '').trim();
  if (!clean) return '';
  if (lang !== 'bn') return clean;

  let out = clean;
  for (const [pattern, replacement] of FABRIC_DESCRIPTOR_BN_MAP) {
    out = out.replace(pattern, replacement);
  }
  return toBengaliNumerals(out);
}
