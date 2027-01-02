import { CONTACT_INFO_CONFIG } from '../config/contactInfo';

export type NavTargetType =
  | 'home'
  | 'tailoring'
  | 'fabrics'
  | 'clothes'
  | 'accessories'
  | 'track'
  | 'account'
  | 'login'
  | 'about'
  | 'contact'
  | 'custom_url';

export type CustomIconName =
  | 'home'
  | 'scissors'
  | 'layers'
  | 'shirt'
  | 'briefcase'
  | 'package'
  | 'user'
  | 'sparkles'
  | 'phone'
  | 'map_pin'
  | 'clock'
  | 'shield'
  | 'truck'
  | 'award'
  | 'ruler';

export type SurfaceBgMode = 'solid' | 'gradient' | 'image';
export type GradientDirection = 'to right' | 'to bottom' | '135deg' | '45deg' | 'radial';

export interface SurfaceBackgroundConfig {
  mode: SurfaceBgMode;
  solidColor: string;
  gradientFrom: string;
  gradientVia?: string;
  gradientTo: string;
  gradientDirection: GradientDirection;
  imageUrl: string;
  imageSize: 'cover' | 'contain';
  imagePosition: 'center' | 'top' | 'bottom';
  overlayColor: string;
  overlayOpacity: number;
  backdropBlur?: boolean;
}

export type FontChoice =
  | 'Plus Jakarta Sans'
  | 'Noto Sans Bengali'
  | 'Playfair Display'
  | 'Cormorant Garamond'
  | 'Outfit'
  | 'DM Sans'
  | 'Cinzel'
  | 'Hind Siliguri';

export type CardRadiusPreset = 'sharp' | 'md' | 'lg' | 'xl';

export type StudioZoneId =
  | 'theme'
  | 'header'
  | 'promo_slider'
  | 'hero'
  | 'hero_card'
  | 'divisions'
  | 'process_card'
  | 'coverage_card'
  | 'footer'
  | 'sections'
  | `section:${string}`;

export type PromoBannerSlideType = 'offer' | 'new_items' | 'clearance' | 'announcement';

export interface PromoBannerSlideConfig {
  id: string;
  type: PromoBannerSlideType;
  visible: boolean;
  badgeEn: string;
  badgeBn: string;
  titleEn: string;
  titleBn: string;
  subtitleEn: string;
  subtitleBn: string;
  ctaLabelEn: string;
  ctaLabelBn: string;
  targetType: NavTargetType;
  customUrl?: string;
  bgFrom: string;
  bgTo: string;
  textColor: string;
  badgeBgColor: string;
  badgeTextColor: string;
  ctaBgColor: string;
  ctaTextColor: string;
}

export interface PromoSliderConfig {
  enabled: boolean;
  autoPlay: boolean;
  intervalSeconds: number;
  showArrows: boolean;
  showDots: boolean;
  slides: PromoBannerSlideConfig[];
}

export const PROMO_SLIDE_TYPE_PRESETS: Record<
  PromoBannerSlideType,
  {
    labelEn: string;
    labelBn: string;
    badgeEn: string;
    badgeBn: string;
    bgFrom: string;
    bgTo: string;
    textColor: string;
    badgeBgColor: string;
    badgeTextColor: string;
    ctaBgColor: string;
    ctaTextColor: string;
  }
> = {
  offer: {
    labelEn: 'Offer',
    labelBn: 'অফার',
    badgeEn: 'Special Offer',
    badgeBn: 'বিশেষ অফার',
    bgFrom: '#1E2530',
    bgTo: '#2C3A52',
    textColor: '#FCFBF8',
    badgeBgColor: 'rgba(252,251,248,0.16)',
    badgeTextColor: '#FCFBF8',
    ctaBgColor: '#FCFBF8',
    ctaTextColor: '#0F172A',
  },
  new_items: {
    labelEn: 'New Items',
    labelBn: 'নতুন আইটেম',
    badgeEn: 'New Arrivals',
    badgeBn: 'নতুন কালেকশন',
    bgFrom: '#064E3B',
    bgTo: '#065F46',
    textColor: '#FCFBF8',
    badgeBgColor: 'rgba(252,251,248,0.16)',
    badgeTextColor: '#FCFBF8',
    ctaBgColor: '#FCFBF8',
    ctaTextColor: '#064E3B',
  },
  clearance: {
    labelEn: 'Clearance Sale',
    labelBn: 'ক্লিয়ারেন্স সেল',
    badgeEn: 'Clearance Sale',
    badgeBn: 'ক্লিয়ারেন্স সেল',
    bgFrom: '#7C2D12',
    bgTo: '#9A3412',
    textColor: '#FCFBF8',
    badgeBgColor: 'rgba(252,251,248,0.18)',
    badgeTextColor: '#FCFBF8',
    ctaBgColor: '#FCFBF8',
    ctaTextColor: '#7C2D12',
  },
  announcement: {
    labelEn: 'Announcement',
    labelBn: 'ঘোষণা',
    badgeEn: 'Atelier Update',
    badgeBn: 'দর্জির আপডেট',
    bgFrom: '#312E81',
    bgTo: '#3730A3',
    textColor: '#FCFBF8',
    badgeBgColor: 'rgba(252,251,248,0.16)',
    badgeTextColor: '#FCFBF8',
    ctaBgColor: '#FCFBF8',
    ctaTextColor: '#1E1B4B',
  },
};

export interface HeaderNavTabConfig {
  id: string;
  labelEn: string;
  labelBn: string;
  icon: CustomIconName;
  targetType: NavTargetType;
  customUrl?: string;
  visible: boolean;
}

export interface HeroButtonConfig {
  id: string;
  labelEn: string;
  labelBn: string;
  targetType: NavTargetType;
  customUrl?: string;
  bgColor: string;
  textColor: string;
  borderColor?: string;
  icon: CustomIconName;
  visible: boolean;
}

export interface ShopCardInfoRow {
  id: string;
  icon: CustomIconName;
  titleEn: string;
  titleBn: string;
  subtitleEn: string;
  subtitleBn: string;
  bgColor: string;
  visible: boolean;
}

export interface DivisionBulletItem {
  id: string;
  textEn: string;
  textBn: string;
}

export interface DivisionCardConfig {
  id: string;
  badgeEn: string;
  badgeBn: string;
  badgeBgColor: string;
  badgeTextColor: string;
  icon: CustomIconName;
  iconBgColor: string;
  imageUrl?: string;
  titleEn: string;
  titleBn: string;
  descriptionEn: string;
  descriptionBn: string;
  bullets: DivisionBulletItem[];
  buttonLabelEn: string;
  buttonLabelBn: string;
  buttonBgColor: string;
  buttonTextColor: string;
  targetType: NavTargetType;
  customUrl?: string;
  cardBgColor: string;
  surfaceBackground?: SurfaceBackgroundConfig;
  textColor?: string;
  mutedTextColor?: string;
  borderColor?: string;
  visible: boolean;
}

export interface ProcessStepConfig {
  id: string;
  stepBadge: string;
  icon: CustomIconName;
  titleEn: string;
  titleBn: string;
  descriptionEn: string;
  descriptionBn: string;
  bgColor: string;
  visible: boolean;
}

export interface DeliveryZoneBarConfig {
  id: string;
  icon: CustomIconName;
  titleEn: string;
  titleBn: string;
  badgeText: string;
  badgeBgColor: string;
  badgeTextColor: string;
  descriptionEn: string;
  descriptionBn: string;
  bgColor: string;
  textColor: string;
  borderColor: string;
  visible: boolean;
}

export type CustomBlockVariant =
  | 'announcement_bar'
  | 'image_banner'
  | 'text_card'
  | 'featured_products'
  | 'split_promo'
  | 'trust_highlights'
  | 'testimonials'
  | 'faq_accordion';

export interface CustomBlockMetricItem {
  id: string;
  value: string;
  labelEn: string;
  labelBn: string;
  detailEn?: string;
  detailBn?: string;
}

export interface CustomBlockTestimonialItem {
  id: string;
  name: string;
  roleEn: string;
  roleBn: string;
  quoteEn: string;
  quoteBn: string;
}

export interface CustomBlockFaqItem {
  id: string;
  questionEn: string;
  questionBn: string;
  answerEn: string;
  answerBn: string;
}

export interface HomepageSectionEntry {
  id: string;
  type: 'promo_slider' | 'hero' | 'divisions' | 'process_coverage' | 'custom_block';
  title: string;
  visible: boolean;
  customBlock?: {
    variant: CustomBlockVariant;
    badgeEn?: string;
    badgeBn?: string;
    headingEn: string;
    headingBn: string;
    bodyEn?: string;
    bodyBn?: string;
    imageUrl?: string;
    imageHeight?: 'sm' | 'md' | 'lg';
    mediaPosition?: 'left' | 'right';
    bgColor: string;
    textColor: string;
    mutedTextColor?: string;
    borderColor: string;
    surfaceBackground?: SurfaceBackgroundConfig;
    paddingSize?: 'compact' | 'standard' | 'spacious';
    headingSize?: 'sm' | 'md' | 'lg';
    textAlign: 'left' | 'center' | 'right';
    buttonLabelEn?: string;
    buttonLabelBn?: string;
    buttonBgColor?: string;
    buttonTextColor?: string;
    buttonTargetType?: NavTargetType;
    buttonCustomUrl?: string;
    productLimit?: number;
    productCategory?: string;
    items?: CustomBlockMetricItem[];
    testimonials?: CustomBlockTestimonialItem[];
    faqs?: CustomBlockFaqItem[];
  };
}

export interface HomepageCustomizationConfig {
  pageTheme: {
    pageBgColor: string;
    pageBgImageUrl: string;
    surfaceBackground?: SurfaceBackgroundConfig;
    primaryAccentColor: string;
    cardBgColor: string;
    primaryTextColor: string;
    mutedTextColor?: string;
    borderColor?: string;
    headingFont?: FontChoice;
    bodyFont?: FontChoice;
    headingScale?: 'compact' | 'standard' | 'large';
    cardRadius?: CardRadiusPreset;
    sectionSpacing: 'compact' | 'standard' | 'spacious';
    containerWidth: 'max-w-6xl' | 'max-w-7xl' | 'max-w-full';
  };
  header: {
    bgColor: string;
    surfaceBackground?: SurfaceBackgroundConfig;
    textColor: string;
    mutedTextColor?: string;
    borderColor: string;
    navPillBarBgColor: string;
    activeTabBgColor: string;
    activeTabTextColor: string;
    linkStyle?: 'pill_bar' | 'clean_text' | 'underline';
    heightPreset?: 'compact' | 'standard' | 'tall';
    sticky: boolean;
    navAlignment: 'left' | 'center' | 'right';
    logoImageUrl: string;
    logoIconBgColor: string;
    logoTextColor: string;
    logoTitle: string;
    logoSize: 'sm' | 'md' | 'lg';
    titleSize: 'sm' | 'md' | 'lg';
    showLanguageButton: boolean;
    showCartButton: boolean;
    cartLabelEn: string;
    cartLabelBn: string;
    cartBgColor: string;
    cartTextColor: string;
    showLoginButton: boolean;
    loginLabelEn: string;
    loginLabelBn: string;
    loginBgColor: string;
    loginTextColor: string;
    navTabs: HeaderNavTabConfig[];
  };
  sections: HomepageSectionEntry[];
  promoSlider: PromoSliderConfig;
  hero: {
    bgType: 'gradient' | 'solid' | 'image';
    bgGradientFrom: string;
    bgGradientVia: string;
    bgGradientTo: string;
    bgSolidColor: string;
    bgImageUrl: string;
    bgOverlayOpacity: number;
    overlayColor?: string;
    surfaceBackground?: SurfaceBackgroundConfig;
    paddingSize?: 'compact' | 'standard' | 'spacious';
    textColor: string;
    mutedTextColor?: string;
    borderColor?: string;
    layoutOrder: 'text_left_card_right' | 'card_left_text_right' | 'stacked';
    showTopBadge: boolean;
    topBadgeEn: string;
    topBadgeBn: string;
    topBadgeBgColor: string;
    topBadgeTextColor: string;
    headingEn: string;
    headingBn: string;
    headingSize: 'sm' | 'md' | 'lg' | 'xl';
    showSubtitle: boolean;
    subtitleEn: string;
    subtitleBn: string;
    buttons: HeroButtonConfig[];
    shopCard: {
      visible: boolean;
      bgColor: string;
      surfaceBackground?: SurfaceBackgroundConfig;
      textColor: string;
      mutedTextColor?: string;
      borderColor?: string;
      logoImageUrl: string;
      iconBgColor: string;
      customTitle: string;
      showStatusBadge: boolean;
      statusBadgeEn: string;
      statusBadgeBn: string;
      statusBadgeBgColor: string;
      statusBadgeTextColor: string;
      infoRows: ShopCardInfoRow[];
      showGuaranteeBar: boolean;
      guaranteeTextEn: string;
      guaranteeTextBn: string;
      guaranteeRightBadge: string;
      guaranteeBgColor: string;
      guaranteeTextColor: string;
    };
  };
  divisions: {
    showSectionHeader: boolean;
    badgeEn: string;
    badgeBn: string;
    titleEn: string;
    titleBn: string;
    subtitleEn: string;
    subtitleBn: string;
    surfaceBackground?: SurfaceBackgroundConfig;
    textColor?: string;
    mutedTextColor?: string;
    borderColor?: string;
    columns: 1 | 2 | 3;
    cards: DivisionCardConfig[];
  };
  processCoverage: {
    layoutOrder: 'process_left' | 'coverage_left' | 'stacked';
    surfaceBackground?: SurfaceBackgroundConfig;
    showProcessCard: boolean;
    processCardBgColor: string;
    processSurface?: SurfaceBackgroundConfig;
    processTextColor?: string;
    processMutedTextColor?: string;
    processBorderColor?: string;
    stepBadgeBgColor?: string;
    stepBadgeTextColor?: string;
    stepTextColor?: string;
    stepBorderColor?: string;
    processBadgeEn: string;
    processBadgeBn: string;
    processTitleEn: string;
    processTitleBn: string;
    steps: ProcessStepConfig[];
    showCoverageCard: boolean;
    coverageCardBgColor: string;
    coverageSurface?: SurfaceBackgroundConfig;
    coverageTextColor?: string;
    coverageMutedTextColor?: string;
    coverageBorderColor?: string;
    coverageBadgeEn: string;
    coverageBadgeBn: string;
    coverageTitleEn: string;
    coverageTitleBn: string;
    zones: DeliveryZoneBarConfig[];
    showBottomLinks: boolean;
    aboutLinkEn: string;
    aboutLinkBn: string;
    contactLinkEn: string;
    contactLinkBn: string;
  };
  footer: {
    visible: boolean;
    bgColor: string;
    surfaceBackground?: SurfaceBackgroundConfig;
    textColor: string;
    mutedTextColor?: string;
    borderColor: string;
    paddingSize?: 'compact' | 'standard' | 'spacious';
    logoImageUrl: string;
    logoBgColor: string;
    brandTitle: string;
    brandSubtitleEn: string;
    brandSubtitleBn: string;
    descriptionEn: string;
    descriptionBn: string;
    showLegalCol: boolean;
    legalTitleEn: string;
    legalTitleBn: string;
    showCompanyCol: boolean;
    companyTitleEn: string;
    companyTitleBn: string;
    showHotlineCol: boolean;
    hotlineTitleEn: string;
    hotlineTitleBn: string;
    addressEn: string;
    addressBn: string;
    phone: string;
    email: string;
    hoursEn: string;
    hoursBn: string;
    copyrightEn: string;
    copyrightBn: string;
  };
}

export function createSurfaceBackground(
  overrides?: Partial<SurfaceBackgroundConfig>
): SurfaceBackgroundConfig {
  return {
    mode: 'solid',
    solidColor: '#FCFBF8',
    gradientFrom: '#1E2530',
    gradientVia: '#2C3A52',
    gradientTo: '#354662',
    gradientDirection: 'to right',
    imageUrl: '',
    imageSize: 'cover',
    imagePosition: 'center',
    overlayColor: '#0F172A',
    overlayOpacity: 65,
    backdropBlur: false,
    ...(overrides || {}),
  };
}

export const DEFAULT_HOMEPAGE_CONFIG: HomepageCustomizationConfig = {
  pageTheme: {
    pageBgColor: '#F4F1EA',
    pageBgImageUrl: '',
    surfaceBackground: createSurfaceBackground({
      mode: 'solid',
      solidColor: '#F4F1EA',
      gradientFrom: '#F4F1EA',
      gradientVia: '#EFECE6',
      gradientTo: '#E8ECF2',
      gradientDirection: 'to bottom',
    }),
    primaryAccentColor: '#2C3A52',
    cardBgColor: '#FCFBF8',
    primaryTextColor: '#1E2530',
    mutedTextColor: '#434C5E',
    borderColor: '#C5CBD4',
    headingFont: 'Plus Jakarta Sans',
    bodyFont: 'Plus Jakarta Sans',
    headingScale: 'standard',
    cardRadius: 'lg',
    sectionSpacing: 'standard',
    containerWidth: 'max-w-7xl',
  },
  header: {
    bgColor: '#FCFBF8',
    surfaceBackground: createSurfaceBackground({
      mode: 'solid',
      solidColor: '#FCFBF8',
      gradientFrom: '#FCFBF8',
      gradientVia: '#F4F1EA',
      gradientTo: '#EFECE6',
      gradientDirection: 'to right',
      backdropBlur: true,
    }),
    textColor: '#1E2530',
    mutedTextColor: '#434C5E',
    borderColor: '#DCE0E6',
    navPillBarBgColor: '#EFECE6',
    activeTabBgColor: '#2C3A52',
    activeTabTextColor: '#FCFBF8',
    linkStyle: 'pill_bar',
    heightPreset: 'standard',
    sticky: true,
    navAlignment: 'center',
    logoImageUrl: '',
    logoIconBgColor: '#2C3A52',
    logoTextColor: '#FCFBF8',
    logoTitle: 'Digital Dorji',
    logoSize: 'md',
    titleSize: 'md',
    showLanguageButton: true,
    showCartButton: true,
    cartLabelEn: 'Cart',
    cartLabelBn: 'কার্ট',
    cartBgColor: '#EFECE6',
    cartTextColor: '#1E2530',
    showLoginButton: false,
    loginLabelEn: 'Login / Create Account',
    loginLabelBn: 'লগইন / অ্যাকাউন্ট খুলুন',
    loginBgColor: '#2C3A52',
    loginTextColor: '#FCFBF8',
    navTabs: [
      {
        id: 'tab_home',
        labelEn: 'Home',
        labelBn: 'হোম',
        icon: 'home',
        targetType: 'home',
        visible: true,
      },
      {
        id: 'tab_tailoring',
        labelEn: 'Tailoring',
        labelBn: 'সেলাই',
        icon: 'scissors',
        targetType: 'tailoring',
        visible: true,
      },
      {
        id: 'tab_fabrics',
        labelEn: 'Fabrics',
        labelBn: 'কাপড়',
        icon: 'layers',
        targetType: 'fabrics',
        visible: true,
      },
      {
        id: 'tab_clothes',
        labelEn: 'Clothes',
        labelBn: 'পোশাক',
        icon: 'shirt',
        targetType: 'clothes',
        visible: true,
      },
      {
        id: 'tab_accessories',
        labelEn: 'Others',
        labelBn: 'অন্যান্য',
        icon: 'briefcase',
        targetType: 'accessories',
        visible: true,
      },
    ],
  },
  sections: [
    { id: 'sec_hero', type: 'hero', title: '1. Hero Banner & Shop Card', visible: true },
    { id: 'sec_promo_slider', type: 'promo_slider', title: 'Promo Banner Slider', visible: true },
    { id: 'sec_divisions', type: 'divisions', title: '2. Service & Product Divisions', visible: true },
    { id: 'sec_process', type: 'process_coverage', title: '3. How It Works & Delivery Zones', visible: true },
  ],
  promoSlider: {
    enabled: true,
    autoPlay: true,
    intervalSeconds: 2.5,
    showArrows: true,
    showDots: true,
    slides: [
      {
        id: 'promo_offer_1',
        type: 'offer',
        visible: true,
        badgeEn: 'Special Offer',
        badgeBn: 'বিশেষ অফার',
        titleEn: 'Up to 25% Off Selected Ready-Made Panjabis & Shirts',
        titleBn: 'নির্বাচিত রেডিমেড পাঞ্জাবি ও শার্টে ২৫% পর্যন্ত ছাড়',
        subtitleEn: 'Limited-time atelier discounts with nationwide delivery.',
        subtitleBn: 'সীমিত সময়ের বিশেষ ডিসকাউন্ট — সারাদেশে দ্রুত ডেলিভারি।',
        ctaLabelEn: 'Shop Offers',
        ctaLabelBn: 'অফার দেখুন',
        targetType: 'custom_url',
        customUrl: '/ready-made?on_sale=true',
        bgFrom: '#1E2530',
        bgTo: '#2C3A52',
        textColor: '#FCFBF8',
        badgeBgColor: 'rgba(252,251,248,0.16)',
        badgeTextColor: '#FCFBF8',
        ctaBgColor: '#FCFBF8',
        ctaTextColor: '#0F172A',
      },
      {
        id: 'promo_new_items_1',
        type: 'new_items',
        visible: true,
        badgeEn: 'New Arrivals',
        badgeBn: 'নতুন কালেকশন',
        titleEn: 'Fresh Linen, Egyptian Cotton & Festive Ready-Made Arrivals',
        titleBn: 'নতুন লিনেন, ইজিপশিয়ান কটন ও উৎসবের রেডিমেড কালেকশন এসেছে',
        subtitleEn: 'Explore our newest styles just added to the storefront.',
        subtitleBn: 'স্টোরে সদ্য যুক্ত হওয়া নতুন ডিজাইন ও পোশাক দেখুন।',
        ctaLabelEn: 'View New Items',
        ctaLabelBn: 'নতুন আইটেম',
        targetType: 'custom_url',
        customUrl: '/ready-made?sort=newest',
        bgFrom: '#064E3B',
        bgTo: '#065F46',
        textColor: '#FCFBF8',
        badgeBgColor: 'rgba(252,251,248,0.16)',
        badgeTextColor: '#FCFBF8',
        ctaBgColor: '#FCFBF8',
        ctaTextColor: '#064E3B',
      },
      {
        id: 'promo_clearance_1',
        type: 'clearance',
        visible: true,
        badgeEn: 'Clearance Sale',
        badgeBn: 'ক্লিয়ারেন্স সেল',
        titleEn: 'Season Clearance — Final Stock at Lowest Atelier Prices',
        titleBn: 'সিজন ক্লিয়ারেন্স সেল — শেষ স্টকে সর্বনিম্ন মূল্যে পোশাক',
        subtitleEn: 'Grab remaining sizes before they are gone for good.',
        subtitleBn: 'স্টক শেষ হওয়ার আগেই পছন্দের সাইজ সংগ্রহ করুন।',
        ctaLabelEn: 'Clearance Deals',
        ctaLabelBn: 'সেল দেখুন',
        targetType: 'custom_url',
        customUrl: '/ready-made?on_sale=true&sort=price_asc',
        bgFrom: '#7C2D12',
        bgTo: '#9A3412',
        textColor: '#FCFBF8',
        badgeBgColor: 'rgba(252,251,248,0.18)',
        badgeTextColor: '#FCFBF8',
        ctaBgColor: '#FCFBF8',
        ctaTextColor: '#7C2D12',
      },
    ],
  },
  hero: {
    bgType: 'gradient',
    bgGradientFrom: '#1E2530',
    bgGradientVia: '#2C3A52',
    bgGradientTo: '#354662',
    bgSolidColor: '#1E2530',
    bgImageUrl: '',
    bgOverlayOpacity: 75,
    overlayColor: '#0F172A',
    surfaceBackground: createSurfaceBackground({
      mode: 'gradient',
      solidColor: '#1E2530',
      gradientFrom: '#1E2530',
      gradientVia: '#2C3A52',
      gradientTo: '#354662',
      gradientDirection: 'to right',
      overlayColor: '#0F172A',
      overlayOpacity: 75,
    }),
    paddingSize: 'standard',
    textColor: '#FCFBF8',
    mutedTextColor: '#E8ECF2',
    borderColor: '#9BA3B0',
    layoutOrder: 'text_left_card_right',
    showTopBadge: true,
    topBadgeEn: 'Digital Dorji • Bespoke Tailoring & Clothing E-Commerce',
    topBadgeBn: 'ডিজিটাল দর্জি • অনলাইন টেইলারিং, থান কাপড় ও রেডিমেড পোশাক',
    topBadgeBgColor: 'rgba(252,251,248,0.15)',
    topBadgeTextColor: '#FCFBF8',
    headingEn: 'Master Craftsmanship & Modern Clothing — All in One Place',
    headingBn: 'নিখুঁত মাস্টার সেলাই, প্রিমিয়াম কাপড় ও রেডিমেড পোশাক — এখন এক ঠিকানায়',
    headingSize: 'lg',
    showSubtitle: true,
    subtitleEn:
      'Custom tailoring with your own fabric, premium shop fabrics by the yard, or ready-made clothing — pick your service below.',
    subtitleBn:
      'নিজের কাপড়ে সেলাই, দোকানের গজ কাপড় ও সেলাই, অথবা রেডিমেড পোশাক — নিচ থেকে আপনার সেবাটি বেছে নিন।',
    buttons: [
      {
        id: 'hero_btn_login',
        labelEn: 'Log in / Create new',
        labelBn: 'লগইন / নতুন অ্যাকাউন্ট',
        targetType: 'login',
        bgColor: '#FCFBF8',
        textColor: '#0F172A',
        icon: 'user',
        visible: true,
      },
      {
        id: 'hero_btn_track',
        labelEn: 'Track Order',
        labelBn: 'অর্ডার ট্র্যাক',
        targetType: 'track',
        bgColor: 'rgba(252,251,248,0.15)',
        textColor: '#FCFBF8',
        icon: 'package',
        visible: true,
      },
    ],
    shopCard: {
      visible: true,
      bgColor: '#FCFBF8',
      surfaceBackground: createSurfaceBackground({
        mode: 'solid',
        solidColor: '#FCFBF8',
      }),
      textColor: '#0F172A',
      mutedTextColor: '#334155',
      borderColor: '#C5CBD4',
      logoImageUrl: '',
      iconBgColor: '#2C3A52',
      customTitle: '',
      showStatusBadge: true,
      statusBadgeEn: 'Open Today',
      statusBadgeBn: 'খোলা আছে',
      statusBadgeBgColor: '#D1FAE5',
      statusBadgeTextColor: '#065F46',
      infoRows: [
        {
          id: 'row_location',
          icon: 'map_pin',
          titleEn: CONTACT_INFO_CONFIG.workshopAddressEn,
          titleBn: CONTACT_INFO_CONFIG.workshopAddressBn,
          subtitleEn: 'Doorstep Fabric Pickup within 3 km radius of Oxygen',
          subtitleBn: 'অক্সিজেন থেকে ৩ কি.মি. ব্যাসার্ধের মধ্যে বাসা থেকে কাপড় পিকআপ ও ডেলিভারি',
          bgColor: '#F4F1EA',
          visible: true,
        },
        {
          id: 'row_hours',
          icon: 'clock',
          titleEn: 'Atelier Hours',
          titleBn: 'দোকানের সময়সূচি',
          subtitleEn: CONTACT_INFO_CONFIG.businessHoursEn,
          subtitleBn: CONTACT_INFO_CONFIG.businessHoursBn,
          bgColor: '#F4F1EA',
          visible: true,
        },
        {
          id: 'row_phone',
          icon: 'phone',
          titleEn: 'Direct Support',
          titleBn: 'হেল্পলাইন ও হোয়াটসঅ্যাপ',
          subtitleEn: CONTACT_INFO_CONFIG.phone,
          subtitleBn: CONTACT_INFO_CONFIG.phone,
          bgColor: '#F4F1EA',
          visible: true,
        },
      ],
      showGuaranteeBar: true,
      guaranteeTextEn: '7-Day Free Alteration Policy',
      guaranteeTextBn: '৭ দিনের ফ্রি ফিটিং ও অল্টারেশন নীতিমালা',
      guaranteeRightBadge: '7-Day Policy',
      guaranteeBgColor: '#FFFBEB',
      guaranteeTextColor: '#451A03',
    },
  },
  divisions: {
    showSectionHeader: true,
    badgeEn: 'Three Business Divisions • One Platform',
    badgeBn: 'একই ওয়েবসাইটে আমাদের ৩টি মূল সেবা ও পণ্য বিভাগ',
    titleEn: 'Select Your Service or Product Option',
    titleBn: 'আপনার পছন্দের সার্ভিস বা প্রোডাক্ট অপশন বেছে নিন',
    subtitleEn: 'Click any division below to open its dedicated catalog and ordering options.',
    subtitleBn: 'যেকোনো বিভাগে ক্লিক করে সরাসরি সেই বিভাগের ডিজাইন বা পণ্যের তালিকা দেখুন।',
    columns: 3,
    cards: [
      {
        id: 'div_tailoring',
        badgeEn: 'Service 01 • 3km Pickup',
        badgeBn: 'সার্ভিস ০১ • ৩ কি.মি. পিকআপ',
        badgeBgColor: '#E8ECF2',
        badgeTextColor: '#0F172A',
        icon: 'scissors',
        iconBgColor: '#2C3A52',
        imageUrl: '',
        titleEn: '1. Custom Tailoring (Own Fabric)',
        titleBn: '১. নিজের কাপড় দিয়ে কাস্টম সেলাই',
        descriptionEn:
          'Send your own fabric and customize every collar, cuff, and fit detail with doorstep pickup.',
        descriptionBn:
          'আপনার নিজের কাপড় দিয়ে পছন্দের ডিজাইন ও নিখুঁত মাপে পোশাক সেলাই করিয়ে নিন।',
        bullets: [
          {
            id: 'b1_1',
            textEn: 'Panjabi, Shirt, Pant, Suit, 3-Piece, Blouse & Abaya',
            textBn: 'পাঞ্জাবি, শার্ট, প্যান্ট, স্যুট, থ্রি-পিস, ব্লাউজ ও বোরকা',
          },
          {
            id: 'b1_2',
            textEn: 'Custom Collar, Neck, Cuff, Placket & Stitching Options',
            textBn: 'পছন্দের কলার, গলা, হাতা, বোতাম ও ডিজাইন কাস্টমাইজেশন',
          },
        ],
        buttonLabelEn: 'Open Tailoring Designs',
        buttonLabelBn: 'সেলাইয়ের ডিজাইন ও অপশন দেখুন',
        buttonBgColor: '#2C3A52',
        buttonTextColor: '#FCFBF8',
        targetType: 'tailoring',
        cardBgColor: '#FCFBF8',
        visible: true,
      },
      {
        id: 'div_fabrics',
        badgeEn: 'Service 02 • Fabric + Stitch',
        badgeBn: 'সার্ভিস ০২ • কাপড় + সেলাই',
        badgeBgColor: '#FEF3C7',
        badgeTextColor: '#451A03',
        icon: 'layers',
        iconBgColor: '#92400E',
        imageUrl: '',
        titleEn: '2. Shop Fabric + Custom Tailoring',
        titleBn: '২. দোকানের থান কাপড় ও সেলাই সেবা',
        descriptionEn:
          'Pick premium fabric by the yard from our store and pair it with custom stitching.',
        descriptionBn:
          'আমাদের স্টোর থেকে গজ হিসেবে প্রিমিয়াম কাপড় পছন্দ করে সাথে সেলাই অর্ডার করুন।',
        bullets: [
          {
            id: 'b2_1',
            textEn: 'Egyptian Cotton, Pure Linen, Silk, Suiting & Georgette',
            textBn: 'প্রিমিয়াম কটন, লিনেন, সিল্ক, স্যুটিং ও জর্জেট থান কাপড়',
          },
          {
            id: 'b2_2',
            textEn: 'Transparent Per-Gaz Pricing + Custom Tailoring',
            textBn: 'গজ অনুযায়ী স্বচ্ছ দাম + কাস্টম ডিজাইনে সেলাই সুবিধা',
          },
        ],
        buttonLabelEn: 'Browse Fabric Store',
        buttonLabelBn: 'থান কাপড়ের স্টোর দেখুন',
        buttonBgColor: '#92400E',
        buttonTextColor: '#FCFBF8',
        targetType: 'fabrics',
        cardBgColor: '#FCFBF8',
        visible: true,
      },
      {
        id: 'div_ready_made',
        badgeEn: 'Product 03 • Nationwide',
        badgeBn: 'প্রোডাক্ট ০৩ • সারাদেশে ডেলিভারি',
        badgeBgColor: '#D1FAE5',
        badgeTextColor: '#064E3B',
        icon: 'shirt',
        iconBgColor: '#065F46',
        imageUrl: '',
        titleEn: '3. Ready-Made Clothing Store',
        titleBn: '৩. রেডিমেড পোশাক ই-কমার্স',
        descriptionEn:
          'Shop ready-to-wear Panjabis, Shirts, and Trousers in standard sizes for fast dispatch.',
        descriptionBn:
          'সেলাইয়ের অপেক্ষা ছাড়াই স্ট্যান্ডার্ড সাইজের রেডিমেড পাঞ্জাবি, শার্ট ও প্যান্ট অর্ডার করুন।',
        bullets: [
          {
            id: 'b3_1',
            textEn: 'Available in Sizes S, M, L, XL & XXL with Color Options',
            textBn: 'S, M, L, XL এবং XXL সাইজ ও বিভিন্ন রঙের ভ্যারিয়েন্ট',
          },
          {
            id: 'b3_2',
            textEn: 'Instant Add-to-Cart & Fast Dispatch (No Tailoring Wait)',
            textBn: 'সরাসরি কার্টে যোগ ও দ্রুত ডিসপ্যাচ (সেলাইয়ের সময় লাগে না)',
          },
        ],
        buttonLabelEn: 'Shop Ready-Made Clothes',
        buttonLabelBn: 'রেডিমেড পোশাক দেখুন',
        buttonBgColor: '#065F46',
        buttonTextColor: '#FCFBF8',
        targetType: 'clothes',
        cardBgColor: '#FCFBF8',
        visible: true,
      },
    ],
  },
  processCoverage: {
    layoutOrder: 'process_left',
    showProcessCard: false,
    processCardBgColor: '#FCFBF8',
    processSurface: createSurfaceBackground({
      mode: 'solid',
      solidColor: '#FCFBF8',
    }),
    processTextColor: '#0F172A',
    processMutedTextColor: '#334155',
    processBorderColor: '#C5CBD4',
    stepBadgeBgColor: '#2C3A52',
    stepBadgeTextColor: '#FCFBF8',
    stepTextColor: '#0F172A',
    stepBorderColor: '#DCE0E6',
    processBadgeEn: 'Atelier Process',
    processBadgeBn: 'আমাদের কাজের প্রক্রিয়া',
    processTitleEn: 'How Digital Dorji Serves You',
    processTitleBn: 'ডিজিটাল দর্জি কীভাবে কাজ করে',
    steps: [
      {
        id: 'step_1',
        stepBadge: 'Step 01',
        icon: 'scissors',
        titleEn: 'Choose Service or Product',
        titleBn: 'সার্ভিস অথবা পোশাক নির্বাচন',
        descriptionEn: 'Pick Own-Fabric Tailoring, Shop Fabric + Tailoring, or Ready-Made Clothing from our top menu.',
        descriptionBn: 'নিজের কাপড় সেলাই, দোকানের কাপড় কিনে সেলাই, অথবা রেডিমেড পোশাক—যেকোনো একটি বেছে নিন।',
        bgColor: '#F4F1EA',
        visible: true,
      },
      {
        id: 'step_2',
        stepBadge: 'Step 02',
        icon: 'ruler',
        titleEn: 'Measurements & Customization',
        titleBn: 'নিখুঁত মাপ ও ডিজাইন কাস্টমাইজেশন',
        descriptionEn: 'Save your body measurements in your account, select standard sizes, or send a sample garment.',
        descriptionBn: 'আপনার অ্যাকাউন্টে নিজের মাপ সংরক্ষণ করুন, স্ট্যান্ডার্ড সাইজ দিন অথবা নমুনার মাপ ব্যবহার করুন।',
        bgColor: '#F4F1EA',
        visible: true,
      },
      {
        id: 'step_3',
        stepBadge: 'Step 03',
        icon: 'award',
        titleEn: 'Pickup & Master Tailoring',
        titleBn: 'কাপড় সংগ্রহ ও মাস্টার কাটিং/সেলাই',
        descriptionEn: 'For own fabric (within 3km Oxygen), our rider collects your cloth. Our master tailors cut, stitch & steam-iron.',
        descriptionBn: 'নিজের কাপড় হলে অক্সিজেনের ৩ কি.মি. এলাকা থেকে রাইডার কাপড় আনবে এবং দক্ষ কারিগর সেলাই সম্পন্ন করবে।',
        bgColor: '#F4F1EA',
        visible: true,
      },
      {
        id: 'step_4',
        stepBadge: 'Step 04',
        icon: 'truck',
        titleEn: 'Live Tracking & Doorstep Delivery',
        titleBn: 'লাইভ স্ট্যাটাস ও হোম ডেলিভারি',
        descriptionEn: 'Track every stage live (Cutting, Stitching, QC, Courier) and pay securely via bKash, Nagad, SSLCommerz or COD.',
        descriptionBn: 'কাটিং থেকে ডেলিভারি পর্যন্ত লাইভ স্ট্যাটাস দেখুন এবং বিকাশ, নগদ, কার্ড বা ক্যাশ অন ডেলিভারিতে পেমেন্ট করুন।',
        bgColor: '#F4F1EA',
        visible: true,
      },
    ],
    showCoverageCard: true,
    coverageCardBgColor: '#FCFBF8',
    coverageSurface: createSurfaceBackground({
      mode: 'solid',
      solidColor: '#FCFBF8',
    }),
    coverageTextColor: '#0F172A',
    coverageMutedTextColor: '#334155',
    coverageBorderColor: '#C5CBD4',
    coverageBadgeEn: 'Service Area & Delivery Zones',
    coverageBadgeBn: 'সার্ভিস এরিয়া ও ডেলিভারি নীতিমালা',
    coverageTitleEn: 'Where We Pickup & Deliver',
    coverageTitleBn: 'পিকআপ ও ডেলিভারি এরিয়া',
    zones: [
      {
        id: 'zone_local',
        icon: 'map_pin',
        titleEn: '3 km Local Fabric Pickup Zone',
        titleBn: '৩ কি.মি. লোকাল কাপড় পিকআপ জোন',
        badgeText: 'Oxygen, CTG',
        badgeBgColor: '#2C3A52',
        badgeTextColor: '#FCFBF8',
        descriptionEn:
          'Available exclusively for Custom Tailoring with Customer-Owned Fabric around Oxygen, Bayazid, Polytechnic, Hill View, and Kulgaon (within ~3 km).',
        descriptionBn:
          'শুধুমাত্র কাস্টমারের নিজের কাপড় দিয়ে সেলাইয়ের জন্য অক্সিজেন, বায়েজিদ, পলিটেকনিক, হিলভিউ ও কুলগাঁও (৩ কি.মি. ব্যাসার্ধ) এলাকায় হোম পিকআপ চালু আছে।',
        bgColor: '#E8ECF2',
        textColor: '#0F172A',
        borderColor: '#C5CBD4',
        visible: true,
      },
      {
        id: 'zone_nationwide',
        icon: 'truck',
        titleEn: 'Nationwide Courier Delivery',
        titleBn: 'সারাদেশে হোম কুরিয়ার ডেলিভারি',
        badgeText: 'All 64 Districts',
        badgeBgColor: '#065F46',
        badgeTextColor: '#FFFFFF',
        descriptionEn:
          'Available for Shop Fabric + Tailoring orders and all Ready-Made Clothing orders anywhere in Chattogram, Dhaka, and all 64 districts of Bangladesh.',
        descriptionBn:
          'আমাদের দোকানের কাপড় কিনে সেলাই এবং রেডিমেড পোশাকের অর্ডার চট্টগ্রাম, ঢাকা সহ সারাদেশের ৬৪ জেলায় কুরিয়ারের মাধ্যমে ডেলিভারি দেওয়া হয়।',
        bgColor: '#ECFDF5',
        textColor: '#022C22',
        borderColor: '#A7F3D0',
        visible: true,
      },
    ],
    showBottomLinks: true,
    aboutLinkEn: 'Read More About Our Shop →',
    aboutLinkBn: 'আমাদের দোকান সম্পর্কে বিস্তারিত →',
    contactLinkEn: 'Contact & Location Map →',
    contactLinkBn: 'যোগাযোগ ও ম্যাপ লোকেশন →',
  },
  footer: {
    visible: true,
    bgColor: '#EFECE6',
    surfaceBackground: createSurfaceBackground({
      mode: 'solid',
      solidColor: '#EFECE6',
      gradientFrom: '#1E2530',
      gradientVia: '#263244',
      gradientTo: '#0F172A',
      gradientDirection: 'to right',
    }),
    textColor: '#1E2530',
    mutedTextColor: '#434C5E',
    borderColor: '#DCE0E6',
    paddingSize: 'standard',
    logoImageUrl: '',
    logoBgColor: '#2C3A52',
    brandTitle: 'Digital Dorji BD',
    brandSubtitleEn: 'Doorstep Bespoke Tailoring Platform',
    brandSubtitleBn: 'ডোরস্টেপ কাস্টম সেলাই ও টেইলারিং',
    descriptionEn:
      "Bangladesh's online tailoring and clothing platform — custom stitching, premium fabrics by the yard, and ready-made wear.",
    descriptionBn:
      'চট্টগ্রামের অক্সিজেনে অবস্থিত অনলাইন টেইলারিং ও ক্লোদিং প্ল্যাটফর্ম — কাস্টম সেলাই, গজ কাপড় ও রেডিমেড পোশাক।',
    showLegalCol: true,
    legalTitleEn: 'Legal & Policies',
    legalTitleBn: 'নীতিমালা ও শর্তাবলী',
    showCompanyCol: true,
    companyTitleEn: 'Company & Craft',
    companyTitleBn: 'প্রতিষ্ঠান ও তথ্য',
    showHotlineCol: true,
    hotlineTitleEn: 'Atelier & Hotline',
    hotlineTitleBn: 'কারখানা ও হটলাইন',
    addressEn: CONTACT_INFO_CONFIG.workshopAddressEn,
    addressBn: CONTACT_INFO_CONFIG.workshopAddressBn,
    phone: CONTACT_INFO_CONFIG.phone,
    email: CONTACT_INFO_CONFIG.email,
    hoursEn: CONTACT_INFO_CONFIG.businessHoursEn,
    hoursBn: CONTACT_INFO_CONFIG.businessHoursBn,
    copyrightEn: 'All rights reserved.',
    copyrightBn: 'সর্বস্বত্ব সংরক্ষিত।',
  },
};

export function mergeHomepageConfig(
  custom?: Partial<HomepageCustomizationConfig> | null
): HomepageCustomizationConfig {
  if (!custom || typeof custom !== 'object') {
    return JSON.parse(JSON.stringify(DEFAULT_HOMEPAGE_CONFIG));
  }

  const pageBgColor = custom.pageTheme?.pageBgColor || DEFAULT_HOMEPAGE_CONFIG.pageTheme.pageBgColor;
  const pageBgImageUrl = custom.pageTheme?.pageBgImageUrl || '';
  const mergedPageSurface = custom.pageTheme?.surfaceBackground
    ? createSurfaceBackground(custom.pageTheme.surfaceBackground)
    : createSurfaceBackground({
        ...DEFAULT_HOMEPAGE_CONFIG.pageTheme.surfaceBackground,
        mode: pageBgImageUrl ? 'image' : 'solid',
        solidColor: pageBgColor,
        imageUrl: pageBgImageUrl,
        overlayOpacity: pageBgImageUrl ? 15 : 0,
      });

  const headerBgColor = custom.header?.bgColor || DEFAULT_HOMEPAGE_CONFIG.header.bgColor;
  const mergedHeaderSurface = custom.header?.surfaceBackground
    ? createSurfaceBackground(custom.header.surfaceBackground)
    : createSurfaceBackground({
        ...DEFAULT_HOMEPAGE_CONFIG.header.surfaceBackground,
        mode: 'solid',
        solidColor: headerBgColor,
      });

  const heroLegacyMode = custom.hero?.bgType || DEFAULT_HOMEPAGE_CONFIG.hero.bgType;
  const mergedHeroSurface = custom.hero?.surfaceBackground
    ? createSurfaceBackground(custom.hero.surfaceBackground)
    : createSurfaceBackground({
        mode: heroLegacyMode,
        solidColor: custom.hero?.bgSolidColor || DEFAULT_HOMEPAGE_CONFIG.hero.bgSolidColor,
        gradientFrom: custom.hero?.bgGradientFrom || DEFAULT_HOMEPAGE_CONFIG.hero.bgGradientFrom,
        gradientVia: custom.hero?.bgGradientVia ?? DEFAULT_HOMEPAGE_CONFIG.hero.bgGradientVia,
        gradientTo: custom.hero?.bgGradientTo || DEFAULT_HOMEPAGE_CONFIG.hero.bgGradientTo,
        gradientDirection: 'to right',
        imageUrl: custom.hero?.bgImageUrl || DEFAULT_HOMEPAGE_CONFIG.hero.bgImageUrl,
        overlayColor: custom.hero?.overlayColor || '#0F172A',
        overlayOpacity: custom.hero?.bgOverlayOpacity ?? DEFAULT_HOMEPAGE_CONFIG.hero.bgOverlayOpacity,
      });

  const shopCardBgColor = custom.hero?.shopCard?.bgColor || DEFAULT_HOMEPAGE_CONFIG.hero.shopCard.bgColor;
  const mergedShopCardSurface = custom.hero?.shopCard?.surfaceBackground
    ? createSurfaceBackground(custom.hero.shopCard.surfaceBackground)
    : createSurfaceBackground({ mode: 'solid', solidColor: shopCardBgColor });

  const processCardBg =
    custom.processCoverage?.processCardBgColor || DEFAULT_HOMEPAGE_CONFIG.processCoverage.processCardBgColor;
  const mergedProcessSurface = custom.processCoverage?.processSurface
    ? createSurfaceBackground(custom.processCoverage.processSurface)
    : createSurfaceBackground({ mode: 'solid', solidColor: processCardBg });

  const coverageCardBg =
    custom.processCoverage?.coverageCardBgColor || DEFAULT_HOMEPAGE_CONFIG.processCoverage.coverageCardBgColor;
  const mergedCoverageSurface = custom.processCoverage?.coverageSurface
    ? createSurfaceBackground(custom.processCoverage.coverageSurface)
    : createSurfaceBackground({ mode: 'solid', solidColor: coverageCardBg });

  const footerBgColor = custom.footer?.bgColor || DEFAULT_HOMEPAGE_CONFIG.footer.bgColor;
  const mergedFooterSurface = custom.footer?.surfaceBackground
    ? createSurfaceBackground(custom.footer.surfaceBackground)
    : createSurfaceBackground({
        ...DEFAULT_HOMEPAGE_CONFIG.footer.surfaceBackground,
        mode: 'solid',
        solidColor: footerBgColor,
      });

  const rawDivCards = Array.isArray(custom.divisions?.cards)
    ? custom.divisions.cards
    : DEFAULT_HOMEPAGE_CONFIG.divisions.cards;

  const baseSections: HomepageSectionEntry[] =
    Array.isArray(custom.sections) && custom.sections.length > 0
      ? custom.sections
      : DEFAULT_HOMEPAGE_CONFIG.sections;

  const hasPromoSliderSection = baseSections.some((s) => s.type === 'promo_slider');
  const mergedSections: HomepageSectionEntry[] = (() => {
    if (hasPromoSliderSection) return baseSections;
    const promoEntry: HomepageSectionEntry = {
      id: 'sec_promo_slider',
      type: 'promo_slider',
      title: 'Promo Banner Slider',
      visible: true,
    };
    const heroIdx = baseSections.findIndex((s) => s.type === 'hero');
    if (heroIdx >= 0) {
      return [
        ...baseSections.slice(0, heroIdx + 1),
        promoEntry,
        ...baseSections.slice(heroIdx + 1),
      ];
    }
    return [promoEntry, ...baseSections];
  })();

  const mergedPromoSlider: PromoSliderConfig = {
    ...DEFAULT_HOMEPAGE_CONFIG.promoSlider,
    ...(custom.promoSlider || {}),
    intervalSeconds:
      typeof custom.promoSlider?.intervalSeconds === 'number' &&
      Number.isFinite(custom.promoSlider.intervalSeconds)
        ? Math.min(8, Math.max(1.5, custom.promoSlider.intervalSeconds))
        : DEFAULT_HOMEPAGE_CONFIG.promoSlider.intervalSeconds,
    slides: Array.isArray(custom.promoSlider?.slides)
      ? custom.promoSlider.slides
      : DEFAULT_HOMEPAGE_CONFIG.promoSlider.slides,
  };

  return {
    pageTheme: {
      ...DEFAULT_HOMEPAGE_CONFIG.pageTheme,
      ...(custom.pageTheme || {}),
      surfaceBackground: mergedPageSurface,
    },
    header: {
      ...DEFAULT_HOMEPAGE_CONFIG.header,
      ...(custom.header || {}),
      surfaceBackground: mergedHeaderSurface,
      navTabs: Array.isArray(custom.header?.navTabs)
        ? custom.header.navTabs
        : DEFAULT_HOMEPAGE_CONFIG.header.navTabs,
    },
    sections: mergedSections,
    promoSlider: mergedPromoSlider,
    hero: {
      ...DEFAULT_HOMEPAGE_CONFIG.hero,
      ...(custom.hero || {}),
      surfaceBackground: mergedHeroSurface,
      buttons: Array.isArray(custom.hero?.buttons)
        ? custom.hero.buttons
        : DEFAULT_HOMEPAGE_CONFIG.hero.buttons,
      shopCard: {
        ...DEFAULT_HOMEPAGE_CONFIG.hero.shopCard,
        ...(custom.hero?.shopCard || {}),
        surfaceBackground: mergedShopCardSurface,
        infoRows: Array.isArray(custom.hero?.shopCard?.infoRows)
          ? custom.hero.shopCard.infoRows
          : DEFAULT_HOMEPAGE_CONFIG.hero.shopCard.infoRows,
      },
    },
    divisions: {
      ...DEFAULT_HOMEPAGE_CONFIG.divisions,
      ...(custom.divisions || {}),
      cards: rawDivCards.map((c) => ({
        ...c,
        surfaceBackground: c.surfaceBackground
          ? createSurfaceBackground(c.surfaceBackground)
          : createSurfaceBackground({ mode: 'solid', solidColor: c.cardBgColor || '#FCFBF8' }),
      })),
    },
    processCoverage: {
      ...DEFAULT_HOMEPAGE_CONFIG.processCoverage,
      ...(custom.processCoverage || {}),
      processSurface: mergedProcessSurface,
      coverageSurface: mergedCoverageSurface,
      steps: Array.isArray(custom.processCoverage?.steps)
        ? custom.processCoverage.steps
        : DEFAULT_HOMEPAGE_CONFIG.processCoverage.steps,
      zones: Array.isArray(custom.processCoverage?.zones)
        ? custom.processCoverage.zones
        : DEFAULT_HOMEPAGE_CONFIG.processCoverage.zones,
    },
    footer: {
      ...DEFAULT_HOMEPAGE_CONFIG.footer,
      ...(custom.footer || {}),
      surfaceBackground: mergedFooterSurface,
    },
  };
}
