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
  'seo.brandSuffix': {
    en: 'Digital Dorji',
    bn: 'ডিজিটাল দর্জি',
  },
  'seo.homeTitle': {
    en: 'Digital Dorji — Custom Tailoring & Doorstep Fabric Service',
    bn: 'ডিজিটাল দর্জি — কাস্টম টেইলারিং ও ডোরস্টেপ ফ্যাব্রিক সেবা',
  },
  'seo.homeDesc': {
    en: 'Custom tailoring, doorstep fabric pickup, ready-made clothing, and live order tracking across Bangladesh.',
    bn: 'বাংলাদেশ জুড়ে কাস্টম টেইলারিং, ডোরস্টেপ কাপড় পিকআপ, রেডিমেড পোশাক ও লাইভ অর্ডার ট্র্যাকিং সেবা।',
  },
  'seo.catalogTitle': {
    en: 'Custom Tailoring Catalog | Digital Dorji',
    bn: 'কাস্টম টেইলারিং ক্যাটালগ | ডিজিটাল দর্জি',
  },
  'seo.catalogDesc': {
    en: 'Order custom-stitched Panjabi, formal shirts, trousers, three-piece suits, blouses, and kids wear with doorstep pickup.',
    bn: 'কাস্টম পাঞ্জাবি, ফরমাল শার্ট, প্যান্ট, থ্রি-পিস, ব্লাউজ ও ছোটদের পোশাক সেলাই অর্ডার করুন ডোরস্টেপ পিকআপ সুবিধাসহ।',
  },
  'seo.fabricCatalogTitle': {
    en: 'Fabric Catalog | Digital Dorji',
    bn: 'কাপড়ের ক্যাটালগ | ডিজিটাল দর্জি',
  },
  'seo.fabricCatalogDesc': {
    en: 'Browse Egyptian cotton, pure linen, mulberry silk, khadi, and suiting fabrics by the gaz for custom tailoring or direct delivery.',
    bn: 'মিশরীয় কটন, খাঁটি লিনেন, মালবেরি সিল্ক, খাদি ও স্যুটিং কাপড় গজ হিসেবে দেখুন ও অর্ডার করুন।',
  },
  'seo.readyMadeTitle': {
    en: 'Ready-Made Collection | Digital Dorji',
    bn: 'রেডিমেড কালেকশন | ডিজিটাল দর্জি',
  },
  'seo.readyMadeDesc': {
    en: 'Shop ready-to-wear Panjabi, formal shirts, trousers, three-piece suits, sarees, and kids wear with fast home delivery.',
    bn: 'প্রিমিয়াম রেডি-টু-ওয়্যার পাঞ্জাবি, ফরমাল শার্ট, ট্রাউজার্স, থ্রি-পিস, শাড়ি ও ছোটদের পোশাক দ্রুত হোম ডেলিভারিসহ।',
  },
  'seo.readyMadeDetailTitle': {
    en: 'Ready-Made Garment | Digital Dorji',
    bn: 'রেডিমেড পোশাক | ডিজিটাল দর্জি',
  },
  'seo.readyMadeDetailDesc': {
    en: 'View ready-to-wear garment details, size chart, available colors, and customization options.',
    bn: 'রেডিমেড পোশাকের বিবরণ, সাইজ চার্ট, রঙ ও কাস্টমাইজেশন অপশন দেখুন।',
  },
  'seo.accessoriesTitle': {
    en: 'Others — Wallets, Bags, Belts & Gifts | Digital Dorji',
    bn: 'অন্যান্য — ওয়ালেট, ব্যাগ, বেল্ট ও গিফট | ডিজিটাল দর্জি',
  },
  'seo.accessoriesDesc': {
    en: 'Shop full-grain leather wallets, messenger bags, brass-buckle formal belts, and curated gift sets.',
    bn: 'ফুল-গ্রেইন লেদার ওয়ালেট, মেসেঞ্জার ব্যাগ, ফরমাল বেল্ট ও গিফট বক্স কালেকশন।',
  },
  'seo.accessoryDetailTitle': {
    en: 'Accessory Details | Digital Dorji',
    bn: 'অন্যান্য পণ্যের বিবরণ | ডিজিটাল দর্জি',
  },
  'seo.accessoryDetailDesc': {
    en: 'View leather accessory specifications, color options, care instructions, and delivery details.',
    bn: 'লেদার ওয়ালেট, ব্যাগ, বেল্ট ও গিফট পণ্যের বিবরণ, রঙ ও ডেলিভারি তথ্য দেখুন।',
  },
  'seo.orderStyleTitle': {
    en: 'Customize Design & Style | Digital Dorji',
    bn: 'ডিজাইন ও স্টাইল কাস্টমাইজেশন | ডিজিটাল দর্জি',
  },
  'seo.orderStyleDesc': {
    en: 'Choose collar, sleeve, pocket, fit, and fabric options for your custom tailored garment.',
    bn: 'আপনার কাস্টম পোশাকের কলার, হাতা, পকেট, ফিটিং ও কাপড়ের ধরন বেছে নিন।',
  },
  'seo.orderFitTitle': {
    en: 'Measurements & Fit | Digital Dorji',
    bn: 'মাপ ও ফিটিং | ডিজিটাল দর্জি',
  },
  'seo.orderFitDesc': {
    en: 'Enter custom body measurements, pick a standard size, or schedule a sample garment pickup.',
    bn: 'নিজের মাপ দিন, স্ট্যান্ডার্ড সাইজ বেছে নিন অথবা স্যাম্পল পোশাক পিকআপ শিডিউল করুন।',
  },
  'seo.orderPickupTitle': {
    en: 'Pickup & Delivery Address | Digital Dorji',
    bn: 'পিকআপ ও ডেলিভারি ঠিকানা | ডিজিটাল দর্জি',
  },
  'seo.orderPickupDesc': {
    en: 'Pin your location or select your district and area for fabric pickup and finished garment delivery.',
    bn: 'কাপড় পিকআপ ও তৈরি পোশাক ডেলিভারির জন্য ম্যাপে পিন দিন অথবা আপনার জেলা ও এলাকা নির্বাচন করুন।',
  },
  'seo.orderReviewTitle': {
    en: 'Review & Confirm Order | Digital Dorji',
    bn: 'অর্ডার রিভিউ ও নিশ্চিতকরণ | ডিজিটাল দর্জি',
  },
  'seo.orderReviewDesc': {
    en: 'Review your tailoring specifications, measurements, delivery charges, and confirm your order.',
    bn: 'আপনার টেইলারিং বিবরণ, মাপ ও ডেলিভারি চার্জ যাচাই করে অর্ডার নিশ্চিত করুন।',
  },
  'seo.trackOrdersTitle': {
    en: 'Live Order Tracking | Digital Dorji',
    bn: 'লাইভ অর্ডার ট্র্যাকিং | ডিজিটাল দর্জি',
  },
  'seo.trackOrdersDesc': {
    en: 'Track your tailoring or ready-made order from pickup and cutting to stitching and doorstep delivery without logging in.',
    bn: 'লগইন ছাড়াই আপনার টেইলারিং বা রেডিমেড অর্ডারের পিকআপ, কাটিং, সেলাই ও ডেলিভারির লাইভ অবস্থা জানুন।',
  },
  'seo.aboutTitle': {
    en: 'About Us | Digital Dorji',
    bn: 'আমাদের সম্পর্কে | ডিজিটাল দর্জি',
  },
  'seo.aboutDesc': {
    en: 'Learn how Digital Dorji combines master tailoring with doorstep pickup, transparent pricing, and nationwide delivery.',
    bn: 'ডিজিটাল দর্জির কাস্টম টেইলারিং সেবা, ডোরস্টেপ পিকআপ, স্বচ্ছ মূল্য ও সারাদেশে ডেলিভারি সম্পর্কে জানুন।',
  },
  'seo.contactTitle': {
    en: 'Contact Us | Digital Dorji',
    bn: 'যোগাযোগ | ডিজিটাল দর্জি',
  },
  'seo.contactDesc': {
    en: 'Contact Digital Dorji for questions about tailoring orders, measurements, fabric pickup, or delivery.',
    bn: 'টেইলারিং অর্ডার, মাপ, কাপড় পিকআপ বা ডেলিভারি সংক্রান্ত যেকোনো প্রশ্নে ডিজিটাল দর্জির সাথে যোগাযোগ করুন।',
  },
  'seo.privacyTitle': {
    en: 'Privacy Policy | Digital Dorji',
    bn: 'গোপনীয়তা নীতি | ডিজিটাল দর্জি',
  },
  'seo.privacyDesc': {
    en: 'Read how Digital Dorji collects, uses, and protects your order, address, and measurement information.',
    bn: 'ডিজিটাল দর্জি কীভাবে আপনার অর্ডার, ঠিকানা ও মাপের তথ্য সংরক্ষণ ও সুরক্ষিত রাখে তা জানুন।',
  },
  'seo.termsTitle': {
    en: 'Terms of Service | Digital Dorji',
    bn: 'শর্তাবলী | ডিজিটাল দর্জি',
  },
  'seo.termsDesc': {
    en: 'Review the terms and conditions for using Digital Dorji tailoring and online shopping services.',
    bn: 'ডিজিটাল দর্জির টেইলারিং ও অনলাইন শপিং সেবা ব্যবহারের শর্তাবলী পড়ুন।',
  },
  'seo.refundTitle': {
    en: 'Refund & Alteration Policy | Digital Dorji',
    bn: 'রিফান্ড ও অলটারেশন নীতি | ডিজিটাল দর্জি',
  },
  'seo.refundDesc': {
    en: 'Understand Digital Dorji policies for refunds, exchanges, and tailoring fit alterations.',
    bn: 'ডিজিটাল দর্জির রিফান্ড, রিটার্ন, এক্সচেঞ্জ ও অলটারেশন নীতিমালা জানুন।',
  },
  'seo.shippingTitle': {
    en: 'Shipping & Delivery Policy | Digital Dorji',
    bn: 'ডেলিভারি নীতি | ডিজিটাল দর্জি',
  },
  'seo.shippingDesc': {
    en: 'See delivery fees by district, free delivery threshold, doorstep fabric pickup zones, and delivery timelines.',
    bn: 'জেলা অনুযায়ী ডেলিভারি চার্জ, ফ্রি ডেলিভারি শর্ত, ডোরস্টেপ কাপড় পিকআপ এলাকা ও ডেলিভারি সময়সূচী জানুন।',
  },
  'seo.loginTitle': {
    en: 'Customer Login | Digital Dorji',
    bn: 'গ্রাহক লগইন | ডিজিটাল দর্জি',
  },
  'seo.loginDesc': {
    en: 'Sign in to your Digital Dorji account to view past orders, saved measurements, and addresses.',
    bn: 'আপনার পূর্ববর্তী অর্ডার, সংরক্ষিত মাপ ও ঠিকানা দেখতে ডিজিটাল দর্জি একাউন্টে লগইন করুন।',
  },
  'seo.signupTitle': {
    en: 'Create Account | Digital Dorji',
    bn: 'নতুন একাউন্ট তৈরি করুন | ডিজিটাল দর্জি',
  },
  'seo.signupDesc': {
    en: 'Create a Digital Dorji customer account to save body measurements, addresses, and track orders easily.',
    bn: 'মাপ ও ঠিকানা সংরক্ষণ এবং সহজে অর্ডার ট্র্যাক করতে ডিজিটাল দর্জি একাউন্ট তৈরি করুন।',
  },
  'seo.accountTitle': {
    en: 'My Account | Digital Dorji',
    bn: 'আমার একাউন্ট | ডিজিটাল দর্জি',
  },
  'seo.accountDesc': {
    en: 'Manage your Digital Dorji orders, saved measurement profiles, and delivery addresses.',
    bn: 'আপনার ডিজিটাল দর্জি অর্ডার, সংরক্ষিত মাপের প্রোফাইল ও ডেলিভারি ঠিকানা পরিচালনা করুন।',
  },
  'seo.adminPortalTitle': {
    en: 'Atelier Master Portal | Digital Dorji',
    bn: 'অ্যাটেলিয়ার মাস্টার পোর্টাল | ডিজিটাল দর্জি',
  },
  'seo.adminPortalDesc': {
    en: 'Order management, tailoring logistics, catalog studio, and customer directory.',
    bn: 'অর্ডার ম্যানেজমেন্ট, টেইলারিং লজিস্টিকস, ক্যাটালগ স্টুডিও ও গ্রাহক ডিরেক্টরি।',
  },
  'seo.staffPortalTitle': {
    en: 'Staff & Local Delivery Portal | Digital Dorji',
    bn: 'স্টাফ ও লোকাল ডেলিভারি পোর্টাল | ডিজিটাল দর্জি',
  },
  'seo.staffPortalDesc': {
    en: 'Workshop staff operations, local fabric pickups, and doorstep delivery management.',
    bn: 'ওয়ার্কশপ স্টাফ কার্যক্রম, লোকাল কাপড় পিকআপ ও ডোরস্টেপ ডেলিভারি ব্যবস্থাপনা।',
  },
  'seo.staffLoginTitle': {
    en: 'Staff Portal Login | Digital Dorji',
    bn: 'স্টাফ পোর্টাল লগইন | ডিজিটাল দর্জি',
  },
  'seo.paymentSandboxTitle': {
    en: 'SSLCommerz Sandbox Gateway | Digital Dorji',
    bn: 'SSLCommerz স্যান্ডবক্স গেটওয়ে | ডিজিটাল দর্জি',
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
