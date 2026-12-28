import React, { useState } from 'react';
import {
  CardRadiusPreset,
  createSurfaceBackground,
  CustomBlockVariant,
  FontChoice,
  HomepageCustomizationConfig,
  HomepageSectionEntry,
  NavTargetType,
  StudioZoneId,
} from '../../../data/defaultHomepageConfig';
import { useTailor } from '../../../context/TailorContext';
import { HOMEPAGE_THEME_PRESETS } from '../../../utils/surfaceStyles';
import {
  ColorPickerField,
  ConfirmDeleteButton,
  ImageUploadControl,
  QuickModeAppearanceHint,
  StudioEditMode,
  SurfaceBackgroundEditor,
} from './BuilderControls';
import {
  ArrowDown,
  ArrowUp,
  Copy,
  Eye,
  EyeOff,
  GripVertical,
  HelpCircle,
  Image as ImageIcon,
  Layers,
  Layout,
  Megaphone,
  MessageSquareQuote,
  Palette,
  Plus,
  ShoppingBag,
  Sparkles,
  Type,
} from 'lucide-react';

export const TARGET_OPTIONS: {
  value: NavTargetType;
  label: string;
  labelEn: string;
  labelBn: string;
}[] = [
  { value: 'home', label: 'Homepage (/)', labelEn: 'Homepage (/)', labelBn: 'হোমপেজ (/)' },
  {
    value: 'tailoring',
    label: 'Custom Tailoring (/catalog)',
    labelEn: 'Custom Tailoring (/catalog)',
    labelBn: 'কাস্টম সেলাই (/catalog)',
  },
  {
    value: 'fabrics',
    label: 'Fabric Store (/fabric-catalog)',
    labelEn: 'Fabric Store (/fabric-catalog)',
    labelBn: 'থান কাপড়ের স্টোর (/fabric-catalog)',
  },
  {
    value: 'clothes',
    label: 'Ready-Made Store (/ready-made)',
    labelEn: 'Ready-Made Store (/ready-made)',
    labelBn: 'রেডিমেড পোশাক (/ready-made)',
  },
  {
    value: 'accessories',
    label: 'Others Store (/accessories)',
    labelEn: 'Others Store (/accessories)',
    labelBn: 'অন্যান্য পণ্য (/accessories)',
  },
  {
    value: 'track',
    label: 'Order Tracking (/track-orders)',
    labelEn: 'Order Tracking (/track-orders)',
    labelBn: 'অর্ডার ট্র্যাকিং (/track-orders)',
  },
  {
    value: 'login',
    label: 'Customer Login (/login)',
    labelEn: 'Customer Login (/login)',
    labelBn: 'গ্রাহক লগইন (/login)',
  },
  {
    value: 'account',
    label: 'Customer Account (/account)',
    labelEn: 'Customer Account (/account)',
    labelBn: 'গ্রাহক অ্যাকাউন্ট (/account)',
  },
  {
    value: 'about',
    label: 'About Us (/about)',
    labelEn: 'About Us (/about)',
    labelBn: 'আমাদের সম্পর্কে (/about)',
  },
  {
    value: 'contact',
    label: 'Contact & Map (/contact)',
    labelEn: 'Contact & Map (/contact)',
    labelBn: 'যোগাযোগ ও ম্যাপ (/contact)',
  },
  {
    value: 'custom_url',
    label: 'Custom Link / URL',
    labelEn: 'Custom Link / URL',
    labelBn: 'কাস্টম লিংক / URL',
  },
];

export function reorderList<T>(list: T[], fromIndex: number, toIndex: number): T[] {
  if (
    fromIndex === toIndex ||
    fromIndex < 0 ||
    toIndex < 0 ||
    fromIndex >= list.length ||
    toIndex >= list.length
  ) {
    return list;
  }
  const copy = [...list];
  const [moved] = copy.splice(fromIndex, 1);
  copy.splice(toIndex, 0, moved);
  return copy;
}

const FONT_CHOICES: { value: FontChoice; labelEn: string; labelBn: string }[] = [
  { value: 'Plus Jakarta Sans', labelEn: 'Plus Jakarta Sans (Clean Modern)', labelBn: 'Plus Jakarta Sans (আধুনিক ও পরিষ্কার)' },
  { value: 'Playfair Display', labelEn: 'Playfair Display (Luxury Serif)', labelBn: 'Playfair Display (এলিগ্যান্ট সেরিফ)' },
  { value: 'Cormorant Garamond', labelEn: 'Cormorant Garamond (Atelier Editorial)', labelBn: 'Cormorant Garamond (ক্লাসিক অ্যাটেলিয়ার)' },
  { value: 'Outfit', labelEn: 'Outfit (Crisp Geometric)', labelBn: 'Outfit (আকর্ষণীয় জ্যামিতিক)' },
  { value: 'DM Sans', labelEn: 'DM Sans (Balanced Studio)', labelBn: 'DM Sans (সুষম স্টুডিও)' },
  { value: 'Cinzel', labelEn: 'Cinzel (Classic Display)', labelBn: 'Cinzel (ক্লাসিক শিরোনাম)' },
  { value: 'Hind Siliguri', labelEn: 'Hind Siliguri (Bilingual Clarity)', labelBn: 'Hind Siliguri (বাংলায় সর্বোচ্চ স্পষ্ট)' },
];

export function createCustomSectionEntry(variant: CustomBlockVariant): HomepageSectionEntry {
  const id = `custom_sec_${Date.now()}`;
  const defaults: Record<CustomBlockVariant, { title: string; block: NonNullable<HomepageSectionEntry['customBlock']> }> = {
    announcement_bar: {
      title: 'Announcement / Promo Bar',
      block: {
        variant: 'announcement_bar',
        badgeEn: 'Special Offer',
        badgeBn: 'বিশেষ অফার',
        headingEn: 'Free Doorstep Pickup within 3km of Oxygen on All Tailoring Orders!',
        headingBn: 'অক্সিজেন ৩ কি.মি. এরিয়ায় সকল সেলাই অর্ডারে ফ্রি হোম পিকআপ!',
        bgColor: '#2C3A52',
        textColor: '#FCFBF8',
        mutedTextColor: '#E8ECF2',
        borderColor: '#354662',
        surfaceBackground: createSurfaceBackground({
          mode: 'gradient',
          gradientFrom: '#1E2530',
          gradientTo: '#2C3A52',
          gradientDirection: 'to right',
        }),
        textAlign: 'left',
        buttonLabelEn: 'Order Now',
        buttonLabelBn: 'অর্ডার করুন',
        buttonBgColor: '#FCFBF8',
        buttonTextColor: '#0F172A',
        buttonTargetType: 'tailoring',
      },
    },
    image_banner: {
      title: 'Promotional Image Banner',
      block: {
        variant: 'image_banner',
        badgeEn: 'Featured Collection',
        badgeBn: 'বিশেষ কালেকশন',
        headingEn: 'Bespoke Eid & Wedding Tailoring Reservations Open',
        headingBn: 'ঈদ ও বিয়ের কাস্টম পাঞ্জাবি-স্যুট বুকিং চলছে',
        bodyEn: 'Reserve your custom fitting slot or explore ready-to-wear festive collections delivered nationwide.',
        bodyBn: 'আপনার পছন্দের ডিজাইনে কাস্টম ফিটিং বুক করুন অথবা রেডিমেড কালেকশন অর্ডার করুন।',
        imageUrl: '',
        imageHeight: 'md',
        bgColor: '#FCFBF8',
        textColor: '#0F172A',
        mutedTextColor: '#334155',
        borderColor: '#C5CBD4',
        surfaceBackground: createSurfaceBackground({ mode: 'solid', solidColor: '#FCFBF8' }),
        paddingSize: 'standard',
        headingSize: 'md',
        textAlign: 'center',
        buttonLabelEn: 'Explore Tailoring',
        buttonLabelBn: 'ডিজাইন দেখুন',
        buttonBgColor: '#2C3A52',
        buttonTextColor: '#FCFBF8',
        buttonTargetType: 'tailoring',
      },
    },
    text_card: {
      title: 'Rich Text & CTA Card',
      block: {
        variant: 'text_card',
        badgeEn: 'Atelier Note',
        badgeBn: 'দর্জির বার্তা',
        headingEn: 'Crafted by Master Tailors in Chattogram',
        headingBn: 'চট্টগ্রামের দক্ষ কারিগরের হাতে নিখুঁত সেলাই',
        bodyEn: 'Every garment goes through pattern drafting, hand finishing, and steam pressing before doorstep delivery.',
        bodyBn: 'প্রতিটি পোশাক কাটিং থেকে স্টিম আয়রন পর্যন্ত নিখুঁতভাবে তৈরি করা হয়।',
        bgColor: '#FCFBF8',
        textColor: '#0F172A',
        mutedTextColor: '#334155',
        borderColor: '#C5CBD4',
        surfaceBackground: createSurfaceBackground({ mode: 'solid', solidColor: '#FCFBF8' }),
        paddingSize: 'standard',
        headingSize: 'md',
        textAlign: 'center',
        buttonLabelEn: 'Learn More',
        buttonLabelBn: 'বিস্তারিত জানুন',
        buttonBgColor: '#2C3A52',
        buttonTextColor: '#FCFBF8',
        buttonTargetType: 'about',
      },
    },
    featured_products: {
      title: 'Featured Ready-Made Showcase',
      block: {
        variant: 'featured_products',
        badgeEn: 'Ready-To-Wear',
        badgeBn: 'রেডিমেড কালেকশন',
        headingEn: 'Featured Ready-Made Arrivals',
        headingBn: 'জনপ্রিয় রেডিমেড পোশাক',
        bodyEn: 'Shop handcrafted Panjabis, shirts, and festive wear ready for immediate dispatch.',
        bodyBn: 'সরাসরি অর্ডারের জন্য তৈরি প্রিমিয়াম পাঞ্জাবি ও শার্ট কালেকশন।',
        bgColor: '#FCFBF8',
        textColor: '#0F172A',
        mutedTextColor: '#334155',
        borderColor: '#C5CBD4',
        surfaceBackground: createSurfaceBackground({ mode: 'solid', solidColor: '#FCFBF8' }),
        paddingSize: 'standard',
        headingSize: 'md',
        textAlign: 'left',
        buttonLabelEn: 'View All Clothes',
        buttonLabelBn: 'সব পোশাক দেখুন',
        buttonBgColor: '#2C3A52',
        buttonTextColor: '#FCFBF8',
        buttonTargetType: 'clothes',
        productLimit: 3,
        productCategory: '',
      },
    },
    split_promo: {
      title: 'Split Story & Media Promo',
      block: {
        variant: 'split_promo',
        badgeEn: 'Atelier Craft',
        badgeBn: 'আমাদের বিশেষত্ব',
        headingEn: 'Your Fabric, Our Precision Cut',
        headingBn: 'আপনার পছন্দের কাপড়, আমাদের নিখুঁত কাটিং',
        bodyEn: 'Send your own fabric from home or pick Italian cotton & linen by the yard. Every stitch is tracked live to your doorstep.',
        bodyBn: 'বাসা থেকে কাপড় পাঠান অথবা আমাদের স্টোর থেকে পছন্দের গজ কাপড় নিয়ে অর্ডার দিন।',
        imageUrl: '',
        imageHeight: 'md',
        mediaPosition: 'left',
        bgColor: '#FCFBF8',
        textColor: '#0F172A',
        mutedTextColor: '#334155',
        borderColor: '#C5CBD4',
        surfaceBackground: createSurfaceBackground({ mode: 'solid', solidColor: '#FCFBF8' }),
        paddingSize: 'standard',
        headingSize: 'md',
        textAlign: 'left',
        buttonLabelEn: 'Start Tailoring',
        buttonLabelBn: 'অর্ডার শুরু করুন',
        buttonBgColor: '#2C3A52',
        buttonTextColor: '#FCFBF8',
        buttonTargetType: 'tailoring',
      },
    },
    trust_highlights: {
      title: 'Atelier Stats & Highlights',
      block: {
        variant: 'trust_highlights',
        badgeEn: 'Proven Craftsmanship',
        badgeBn: 'গ্রাহকের আস্থা',
        headingEn: 'Precision Tailoring by the Numbers',
        headingBn: 'সংখ্যায় ডিজিটাল দর্জি',
        bgColor: '#1E2530',
        textColor: '#FCFBF8',
        mutedTextColor: '#CBD5E1',
        borderColor: 'rgba(226,232,240,0.2)',
        surfaceBackground: createSurfaceBackground({
          mode: 'gradient',
          gradientFrom: '#1E2530',
          gradientTo: '#2C3A52',
          gradientDirection: 'to right',
        }),
        paddingSize: 'standard',
        headingSize: 'md',
        textAlign: 'center',
        items: [
          { id: 'm1', value: '4,800+', labelEn: 'Garments Stitched', labelBn: 'তৈরি পোশাক', detailEn: 'Master artisan QC checked', detailBn: 'নিখুঁত মান নিয়ন্ত্রণ' },
          { id: 'm2', value: '7 Days', labelEn: 'Free Alteration', labelBn: 'ফ্রি অল্টারেশন', detailEn: '100% fitting guarantee', detailBn: 'শতভাগ ফিটিং গ্যারান্টি' },
          { id: 'm3', value: '3 km', labelEn: 'Free Fabric Pickup', labelBn: 'ফ্রি পিকআপ এরিয়া', detailEn: 'Around Oxygen, Chattogram', detailBn: 'অক্সিজেন এলাকায়' },
          { id: 'm4', value: '64', labelEn: 'Districts Delivered', labelBn: 'জেলায় ডেলিভারি', detailEn: 'Fabrics & ready-made courier', detailBn: 'সারাদেশে কুরিয়ার' },
        ],
      },
    },
    testimonials: {
      title: 'Customer Testimonials',
      block: {
        variant: 'testimonials',
        badgeEn: 'Customer Reviews',
        badgeBn: 'গ্রাহকের মতামত',
        headingEn: 'Trusted Across Chattogram & Bangladesh',
        headingBn: 'গ্রাহকদের সন্তুষ্টির গল্প',
        bgColor: '#FCFBF8',
        textColor: '#0F172A',
        mutedTextColor: '#334155',
        borderColor: '#C5CBD4',
        surfaceBackground: createSurfaceBackground({ mode: 'solid', solidColor: '#FCFBF8' }),
        paddingSize: 'standard',
        headingSize: 'md',
        textAlign: 'center',
        testimonials: [
          {
            id: 't1',
            name: 'Tanvir Ahmed',
            roleEn: 'Nasirabad, Chattogram',
            roleBn: 'নাসিরাবাদ, চট্টগ্রাম',
            quoteEn: 'Saved my measurements once and ordered two custom Panjabis—delivery and collar finish were spot on.',
            quoteBn: 'একবার মাপ সেভ করে দুটি পাঞ্জাবি অর্ডার করেছিলাম, ফিটিং এবং কলারের কাজ অসাধারণ হয়েছে।',
          },
          {
            id: 't2',
            name: 'Nusrat Jahan',
            roleEn: 'Gulshan, Dhaka',
            roleBn: 'গুলশান, ঢাকা',
            quoteEn: 'Bought Egyptian cotton by the yard and had a 3-piece stitched. Live stage tracking kept me updated at every step.',
            quoteBn: 'থান কাপড় কিনে থ্রি-পিস সেলাই করিয়েছি। লাইভ ট্র্যাকিংয়ের মাধ্যমে প্রতিটি ধাপ দেখতে পেরেছি।',
          },
          {
            id: 't3',
            name: 'Mahmudul Hasan',
            roleEn: 'Oxygen, Chattogram',
            roleBn: 'অক্সিজেন, চট্টগ্রাম',
            quoteEn: 'The rider picked up my own suit fabric right from home within an hour and delivered cleanly pressed.',
            quoteBn: 'বাসা থেকে এক ঘণ্টার মধ্যেই রাইডার কাপড় নিয়ে গিয়ে নিখুঁতভাবে স্যুট ডেলিভারি দিয়েছে।',
          },
        ],
      },
    },
    faq_accordion: {
      title: 'FAQ & Tailoring Guide',
      block: {
        variant: 'faq_accordion',
        badgeEn: 'Frequently Asked',
        badgeBn: 'সচরাচর জিজ্ঞাসা',
        headingEn: 'Tailoring, Measurements & Delivery Questions',
        headingBn: 'সেলাই, মাপ ও ডেলিভারি বিষয়ক প্রশ্নোত্তর',
        bgColor: '#FCFBF8',
        textColor: '#0F172A',
        mutedTextColor: '#334155',
        borderColor: '#C5CBD4',
        surfaceBackground: createSurfaceBackground({ mode: 'solid', solidColor: '#FCFBF8' }),
        paddingSize: 'standard',
        headingSize: 'md',
        textAlign: 'left',
        faqs: [
          {
            id: 'f1',
            questionEn: 'How does 3km doorstep fabric pickup work?',
            questionBn: '৩ কি.মি. হোম পিকআপ কীভাবে কাজ করে?',
            answerEn: 'If you are within 3km of Oxygen Moor, Chattogram, our rider picks up your fabric and optional sample garment directly from your address.',
            answerBn: 'চট্টগ্রামের অক্সিজেন মোড় থেকে ৩ কি.মি. এরিয়ায় আমাদের রাইডার বাসা থেকে আপনার কাপড় ও নমুনা সংগ্রহ করে।',
          },
          {
            id: 'f2',
            questionEn: 'Can I request alterations after delivery?',
            questionBn: 'ডেলিভারির পর কি ফিটিং অল্টার করা যাবে?',
            answerEn: 'Yes, every custom tailored garment includes a 7-day free fitting and alteration guarantee.',
            answerBn: 'হ্যাঁ, প্রতিটি কাস্টম পোশাকের সাথে ৭ দিনের ফ্রি অল্টারেশন গ্যারান্টি রয়েছে।',
          },
        ],
      },
    },
  };

  return {
    id,
    type: 'custom_block',
    title: defaults[variant].title,
    visible: true,
    customBlock: defaults[variant].block,
  };
}

const SECTION_LIBRARY: {
  variant: CustomBlockVariant;
  labelEn: string;
  labelBn: string;
  descEn: string;
  descBn: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  {
    variant: 'announcement_bar',
    labelEn: 'Announcement Bar',
    labelBn: 'ঘোষণা ব্যানার',
    descEn: 'Slim promo banner + CTA',
    descBn: 'সংক্ষিপ্ত অফার বার ও বাটন',
    icon: Megaphone,
  },
  {
    variant: 'featured_products',
    labelEn: 'Product Showcase',
    labelBn: 'পণ্য প্রদর্শনী',
    descEn: 'Live Ready-Made grid',
    descBn: 'লাইভ রেডিমেড পণ্যের গ্রিড',
    icon: ShoppingBag,
  },
  {
    variant: 'split_promo',
    labelEn: 'Split Story & Photo',
    labelBn: 'ছবি ও গল্প ব্লক',
    descEn: 'Media + copy + CTA',
    descBn: 'একপাশে ছবি, অন্যপাশে লেখা',
    icon: Layers,
  },
  {
    variant: 'trust_highlights',
    labelEn: 'Stats & Highlights',
    labelBn: 'সাফল্যের সংখ্যা',
    descEn: '4-column metric strip',
    descBn: '৪টি গুরুত্বপূর্ণ পরিসংখ্যান',
    icon: Sparkles,
  },
  {
    variant: 'testimonials',
    labelEn: 'Testimonials',
    labelBn: 'গ্রাহকের মতামত',
    descEn: 'Customer review cards',
    descBn: 'সন্তুষ্ট গ্রাহকদের রিভিউ কার্ড',
    icon: MessageSquareQuote,
  },
  {
    variant: 'faq_accordion',
    labelEn: 'FAQ Accordion',
    labelBn: 'প্রশ্নোত্তর তালিকা',
    descEn: 'Expandable Q&A list',
    descBn: 'ক্লিক করলে উত্তর খুলবে',
    icon: HelpCircle,
  },
  {
    variant: 'image_banner',
    labelEn: 'Image Banner',
    labelBn: 'বড় ছবির ব্যানার',
    descEn: 'Wide banner + heading',
    descBn: 'বড় ছবি ও শিরোনাম ব্যানার',
    icon: ImageIcon,
  },
  {
    variant: 'text_card',
    labelEn: 'Rich Text Card',
    labelBn: 'লেখা ও বাটন কার্ড',
    descEn: 'Centered text + button',
    descBn: 'দোকানের বার্তা ও বাটন কার্ড',
    icon: Type,
  },
];

function getSectionDisplayLabel(
  sec: HomepageSectionEntry,
  t: (en: string, bn: string) => string
): { title: string; subtitle: string } {
  if (sec.type === 'hero') {
    return {
      title: t('Hero Banner', 'হিরো ব্যানার'),
      subtitle: t('Core Section • Tap to edit', 'মূল অংশ • এডিট করতে ট্যাপ করুন'),
    };
  }
  if (sec.type === 'promo_slider') {
    return {
      title: t('Promo Banner Slider', 'প্রমো ব্যানার স্লাইডার'),
      subtitle: t('Core Section • Tap to edit', 'মূল অংশ • এডিট করতে ট্যাপ করুন'),
    };
  }
  if (sec.type === 'divisions') {
    return {
      title: t('Service & Product Divisions', 'সেবা ও পণ্য বিভাগসমূহ'),
      subtitle: t('Core Section • Tap to edit', 'মূল অংশ • এডিট করতে ট্যাপ করুন'),
    };
  }
  if (sec.type === 'process_coverage') {
    return {
      title: t('Delivery Coverage & Zones', 'ডেলিভারি এলাকা ও জোন'),
      subtitle: t('Core Section • Tap to edit', 'মূল অংশ • এডিট করতে ট্যাপ করুন'),
    };
  }
  const libMatch = SECTION_LIBRARY.find((item) => item.variant === sec.customBlock?.variant);
  return {
    title: sec.customBlock
      ? t(sec.customBlock.headingEn || sec.title, sec.customBlock.headingBn || sec.title)
      : sec.title,
    subtitle: libMatch
      ? `${t('Custom', 'কাস্টম')} · ${t(libMatch.labelEn, libMatch.labelBn)}`
      : t('Custom Block', 'কাস্টম সেকশন'),
  };
}

export const SectionsManagerPanel: React.FC<{
  config: HomepageCustomizationConfig;
  updateConfig: (fn: (prev: HomepageCustomizationConfig) => HomepageCustomizationConfig) => void;
  onSelectZone: (zone: StudioZoneId) => void;
}> = ({ config, updateConfig, onSelectZone }) => {
  const { t } = useTailor();
  const [dragIdx, setDragIdx] = useState<number | null>(null);

  const handleAdd = (variant: CustomBlockVariant) => {
    const newSec = createCustomSectionEntry(variant);
    updateConfig((prev) => ({
      ...prev,
      sections: [...prev.sections, newSec],
    }));
    onSelectZone(`section:${newSec.id}`);
  };

  const handleDuplicate = (sec: HomepageSectionEntry) => {
    if (sec.type !== 'custom_block' || !sec.customBlock) return;
    const copy: HomepageSectionEntry = {
      ...JSON.parse(JSON.stringify(sec)),
      id: `custom_sec_${Date.now()}`,
      title: `${sec.title} (Copy)`,
    };
    updateConfig((prev) => ({
      ...prev,
      sections: [...prev.sections, copy],
    }));
    onSelectZone(`section:${copy.id}`);
  };

  return (
    <div className="space-y-4">
      <div>
        <h3 className="text-sm font-extrabold text-[#0F172A] flex items-center gap-1.5">
          <Layout className="w-4 h-4 text-[#1E293B]" />
          <span>{t('Homepage Section Layout & Order', 'হোমপেজের সেকশন ও ক্রম')}</span>
        </h3>
        <p className="text-xs text-[#475569] mt-0.5">
          {t(
            'Reorder sections, hide/show them, or tap any section to customize it.',
            'সেকশনগুলো উপরে-নিচে সাজান, চালু/বন্ধ করুন অথবা যেকোনোটিতে ট্যাপ করে এডিট করুন।'
          )}
        </p>
      </div>

      <div className="space-y-2.5">
        {config.sections.map((sec, idx) => {
          const targetZone: StudioZoneId =
            sec.type === 'promo_slider'
              ? 'promo_slider'
              : sec.type === 'hero'
              ? 'hero'
              : sec.type === 'divisions'
              ? 'divisions'
              : sec.type === 'process_coverage'
              ? 'coverage_card'
              : `section:${sec.id}`;

          const display = getSectionDisplayLabel(sec, t);

          return (
            <div
              key={sec.id}
              draggable
              onDragStart={() => setDragIdx(idx)}
              onDragOver={(e) => e.preventDefault()}
              onDrop={() => {
                if (dragIdx === null) return;
                updateConfig((prev) => ({
                  ...prev,
                  sections: reorderList(prev.sections, dragIdx, idx),
                }));
                setDragIdx(null);
              }}
              className={`rounded-xl border p-2.5 space-y-2 transition-colors ${
                sec.visible
                  ? 'bg-[#FCFBF8] border-[#DCE0E6]'
                  : 'bg-[#EFECE6] border-[#DCE0E6] opacity-70'
              }`}
            >
              <div className="flex items-center gap-2 min-w-0">
                <GripVertical className="w-4 h-4 text-[#94A3B8] shrink-0 cursor-grab hidden sm:block" />
                <button
                  type="button"
                  onClick={() => onSelectZone(targetZone)}
                  className="text-left min-w-0 flex-1 min-h-[44px] flex flex-col justify-center cursor-pointer hover:text-[#1E293B]"
                >
                  <p className="text-xs font-extrabold text-[#0F172A] truncate">{display.title}</p>
                  <p className="text-[11px] text-[#64748B] font-medium truncate">{display.subtitle}</p>
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-[#EFECE6]">
                <button
                  type="button"
                  disabled={idx === 0}
                  onClick={() =>
                    updateConfig((prev) => ({
                      ...prev,
                      sections: reorderList(prev.sections, idx, idx - 1),
                    }))
                  }
                  className="min-h-[40px] min-w-[40px] rounded-lg border border-[#DCE0E6] bg-[#F6F4EF] hover:bg-[#EFECE6] disabled:opacity-30 inline-flex items-center justify-center cursor-pointer"
                  title={t('Move Up', 'উপরে নিন')}
                  aria-label={t('Move Up', 'উপরে নিন')}
                >
                  <ArrowUp className="w-4 h-4 text-[#1E293B]" />
                </button>
                <button
                  type="button"
                  disabled={idx === config.sections.length - 1}
                  onClick={() =>
                    updateConfig((prev) => ({
                      ...prev,
                      sections: reorderList(prev.sections, idx, idx + 1),
                    }))
                  }
                  className="min-h-[40px] min-w-[40px] rounded-lg border border-[#DCE0E6] bg-[#F6F4EF] hover:bg-[#EFECE6] disabled:opacity-30 inline-flex items-center justify-center cursor-pointer"
                  title={t('Move Down', 'নিচে নিন')}
                  aria-label={t('Move Down', 'নিচে নিন')}
                >
                  <ArrowDown className="w-4 h-4 text-[#1E293B]" />
                </button>
                <button
                  type="button"
                  onClick={() =>
                    updateConfig((prev) => ({
                      ...prev,
                      sections: prev.sections.map((s) =>
                        s.id === sec.id ? { ...s, visible: !s.visible } : s
                      ),
                    }))
                  }
                  className="min-h-[40px] px-2.5 rounded-lg border border-[#DCE0E6] bg-[#F6F4EF] hover:bg-[#EFECE6] inline-flex items-center gap-1.5 text-[11px] font-bold text-[#1E293B] cursor-pointer"
                  title={sec.visible ? t('Hide section', 'লুকান') : t('Show section', 'দেখান')}
                >
                  {sec.visible ? (
                    <>
                      <Eye className="w-4 h-4 text-emerald-700" />
                      <span>{t('Visible', 'দৃশ্যমান')}</span>
                    </>
                  ) : (
                    <>
                      <EyeOff className="w-4 h-4 text-[#64748B]" />
                      <span>{t('Hidden', 'লুকানো')}</span>
                    </>
                  )}
                </button>
                {sec.type === 'custom_block' && (
                  <>
                    <button
                      type="button"
                      onClick={() => handleDuplicate(sec)}
                      className="min-h-[40px] min-w-[40px] rounded-lg border border-[#DCE0E6] bg-[#F6F4EF] hover:bg-[#EFECE6] inline-flex items-center justify-center cursor-pointer"
                      title={t('Duplicate section', 'কপি করুন')}
                      aria-label={t('Duplicate section', 'কপি করুন')}
                    >
                      <Copy className="w-4 h-4 text-[#334155]" />
                    </button>
                    <div className="ml-auto">
                      <ConfirmDeleteButton
                        compact
                        onConfirm={() =>
                          updateConfig((prev) => ({
                            ...prev,
                            sections: prev.sections.filter((s) => s.id !== sec.id),
                          }))
                        }
                        title={t('Delete section', 'সেকশন মুছে ফেলুন')}
                      />
                    </div>
                  </>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Add New Section Library */}
      <div className="pt-3 border-t border-[#DCE0E6] space-y-2.5">
        <div className="flex items-center gap-1.5 text-xs font-extrabold text-[#0F172A]">
          <Plus className="w-4 h-4 text-[#1E293B]" />
          <span>{t('Add New Custom Section', 'নতুন কাস্টম সেকশন যোগ করুন')}</span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          {SECTION_LIBRARY.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.variant}
                type="button"
                onClick={() => handleAdd(item.variant)}
                className="min-h-[56px] p-3 rounded-xl border border-[#DCE0E6] bg-[#FCFBF8] hover:border-[#1E293B] hover:bg-[#EFECE6]/60 text-left transition-all cursor-pointer space-y-0.5"
              >
                <div className="flex items-center gap-1.5 text-xs font-extrabold text-[#0F172A]">
                  <Icon className="w-4 h-4 text-[#1E293B] shrink-0" />
                  <span className="truncate">{t(item.labelEn, item.labelBn)}</span>
                </div>
                <p className="text-[11px] text-[#475569] leading-tight">
                  {t(item.descEn, item.descBn)}
                </p>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};

export const ThemeInspector: React.FC<{
  config: HomepageCustomizationConfig;
  updateConfig: (fn: (prev: HomepageCustomizationConfig) => HomepageCustomizationConfig) => void;
  editMode?: StudioEditMode;
  onOpenAdvanced?: () => void;
}> = ({ config, updateConfig, editMode = 'quick', onOpenAdvanced }) => {
  const { t } = useTailor();
  const theme = config.pageTheme;
  const updateTheme = (patch: Partial<HomepageCustomizationConfig['pageTheme']>) => {
    updateConfig((prev) => ({
      ...prev,
      pageTheme: { ...prev.pageTheme, ...patch },
    }));
  };

  return (
    <div className="space-y-4">
      <div>
        <h3 className="text-sm font-extrabold text-[#0F172A] flex items-center gap-1.5">
          <Palette className="w-4 h-4 text-[#1E293B]" />
          <span>{t('Page Theme, Fonts & Layout', 'পেজ থিম, ফন্ট ও লেআউট')}</span>
        </h3>
        <p className="text-xs text-[#475569] mt-0.5">
          {t(
            'Pick a ready-made storefront theme preset or customize fonts and colors.',
            'এক ক্লিকে রেডিমেড থিম বেছে নিন অথবা অ্যাডভান্সড মোডে রঙ ও ফন্ট সাজান।'
          )}
        </p>
      </div>

      {/* Curated Theme Presets */}
      <div className="space-y-2">
        <span className="block text-xs font-bold text-[#1E293B]">
          {t('One-Click Storefront Theme Presets', 'এক-ক্লিক স্টোরফ্রন্ট থিম প্রিসেট')}
        </span>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          {HOMEPAGE_THEME_PRESETS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              onClick={() => updateConfig((prev) => preset.apply(prev))}
              className="min-h-[64px] p-3 rounded-xl border border-[#DCE0E6] bg-[#FCFBF8] hover:border-[#1E293B] text-left cursor-pointer transition-all space-y-1.5"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-extrabold text-[#0F172A]">{preset.name}</span>
                <div className="flex items-center gap-1 shrink-0">
                  {preset.swatches.map((hex, i) => (
                    <span
                      key={i}
                      style={{ backgroundColor: hex }}
                      className="w-3.5 h-3.5 rounded-full border border-[#C5CBD4]"
                    />
                  ))}
                </div>
              </div>
              <p className="text-[11px] text-[#475569] leading-tight">{preset.subtitle}</p>
            </button>
          ))}
        </div>
      </div>

      {editMode === 'quick' ? (
        <QuickModeAppearanceHint onOpenAdvanced={onOpenAdvanced} />
      ) : (
        <>
          <SurfaceBackgroundEditor
            title={t('Page Shell Background', 'পুরো পেজের ব্যাকগ্রাউন্ড')}
            surface={theme.surfaceBackground}
            onChange={(nextSurface) =>
              updateTheme({
                surfaceBackground: nextSurface,
                pageBgColor: nextSurface.solidColor,
                pageBgImageUrl: nextSurface.mode === 'image' ? nextSurface.imageUrl : '',
              })
            }
            textColor={theme.primaryTextColor}
            mutedTextColor={theme.mutedTextColor || '#434C5E'}
            borderColor={theme.borderColor || '#C5CBD4'}
            onColorsChange={(colors) =>
              updateTheme({
                ...(colors.textColor ? { primaryTextColor: colors.textColor } : {}),
                ...(colors.mutedTextColor ? { mutedTextColor: colors.mutedTextColor } : {}),
                ...(colors.borderColor ? { borderColor: colors.borderColor } : {}),
              })
            }
            showBlurOption={false}
          />

          {/* Typography & Global Sizing */}
          <div className="rounded-xl border border-[#DCE0E6] bg-[#FCFBF8] p-3.5 space-y-3">
            <span className="block text-xs font-extrabold text-[#0F172A]">
              {t('Typography & Layout Proportions', 'ফন্ট ও লেআউট অনুপাত')}
            </span>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <label className="block text-[11px] font-bold text-[#1E293B] mb-1">
                  {t('Display / Heading Font', 'শিরোনামের ফন্ট')}
                </label>
                <select
                  value={theme.headingFont || 'Plus Jakarta Sans'}
                  onChange={(e) => updateTheme({ headingFont: e.target.value as FontChoice })}
                  className="w-full min-h-[42px] px-2.5 py-2 bg-[#F6F4EF] border border-[#C5CBD4] rounded-xl text-xs font-semibold text-[#0F172A]"
                >
                  {FONT_CHOICES.map((f) => (
                    <option key={f.value} value={f.value}>
                      {t(f.labelEn, f.labelBn)}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-bold text-[#1E293B] mb-1">
                  {t('Body Copy Font', 'মূল লেখার ফন্ট')}
                </label>
                <select
                  value={theme.bodyFont || 'Plus Jakarta Sans'}
                  onChange={(e) => updateTheme({ bodyFont: e.target.value as FontChoice })}
                  className="w-full min-h-[42px] px-2.5 py-2 bg-[#F6F4EF] border border-[#C5CBD4] rounded-xl text-xs font-semibold text-[#0F172A]"
                >
                  {FONT_CHOICES.map((f) => (
                    <option key={f.value} value={f.value}>
                      {t(f.labelEn, f.labelBn)}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-[#1E293B] mb-1">
                  {t('Card Corner Style', 'কার্ডের কোণার স্টাইল')}
                </label>
                <select
                  value={theme.cardRadius || 'lg'}
                  onChange={(e) => updateTheme({ cardRadius: e.target.value as CardRadiusPreset })}
                  className="w-full min-h-[42px] px-2.5 py-2 bg-[#F6F4EF] border border-[#C5CBD4] rounded-xl text-xs font-semibold text-[#0F172A]"
                >
                  <option value="sharp">{t('Sharp (6px)', 'তীক্ষ্ণ কোণা (6px)')}</option>
                  <option value="md">{t('Rounded (12px)', 'মাঝারি গোল (12px)')}</option>
                  <option value="lg">{t('Soft Atelier (16px)', 'নরম অ্যাটেলিয়ার (16px)')}</option>
                  <option value="xl">{t('Extra Soft (24px)', 'বেশি গোল (24px)')}</option>
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-[#1E293B] mb-1">
                  {t('Section Vertical Rhythm', 'সেকশনগুলোর মাঝের ফাঁকা')}
                </label>
                <select
                  value={theme.sectionSpacing}
                  onChange={(e) =>
                    updateTheme({ sectionSpacing: e.target.value as 'compact' | 'standard' | 'spacious' })
                  }
                  className="w-full min-h-[42px] px-2.5 py-2 bg-[#F6F4EF] border border-[#C5CBD4] rounded-xl text-xs font-semibold text-[#0F172A]"
                >
                  <option value="compact">{t('Compact', 'কমপ্যাক্ট')}</option>
                  <option value="standard">{t('Standard', 'স্ট্যান্ডার্ড')}</option>
                  <option value="spacious">{t('Spacious', 'প্রশস্ত')}</option>
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-[#1E293B] mb-1">
                  {t('Page Container Width', 'পেজের প্রস্থ')}
                </label>
                <select
                  value={theme.containerWidth}
                  onChange={(e) =>
                    updateTheme({
                      containerWidth: e.target.value as 'max-w-6xl' | 'max-w-7xl' | 'max-w-full',
                    })
                  }
                  className="w-full min-h-[42px] px-2.5 py-2 bg-[#F6F4EF] border border-[#C5CBD4] rounded-xl text-xs font-semibold text-[#0F172A]"
                >
                  <option value="max-w-6xl">{t('Focused (1152px)', 'সংকুচিত (1152px)')}</option>
                  <option value="max-w-7xl">{t('Standard Wide (1280px)', 'স্ট্যান্ডার্ড (1280px)')}</option>
                  <option value="max-w-full">{t('Full Bleed (100%)', 'পূর্ণ স্ক্রিন (100%)')}</option>
                </select>
              </div>

              <ColorPickerField
                label={t('Primary Brand Accent', 'মূল ব্র্যান্ড অ্যাক্সেন্ট রঙ')}
                value={theme.primaryAccentColor}
                onChange={(val) => updateTheme({ primaryAccentColor: val })}
              />
            </div>
          </div>
        </>
      )}
    </div>
  );
};

export const CustomSectionInspector: React.FC<{
  section: HomepageSectionEntry;
  config: HomepageCustomizationConfig;
  updateConfig: (fn: (prev: HomepageCustomizationConfig) => HomepageCustomizationConfig) => void;
  editMode?: StudioEditMode;
  onOpenAdvanced?: () => void;
}> = ({ section, updateConfig, editMode = 'quick', onOpenAdvanced }) => {
  const { t } = useTailor();
  const block = section.customBlock;
  if (!block) return null;

  const updateBlock = (
    patch: Partial<NonNullable<HomepageSectionEntry['customBlock']>>
  ) => {
    updateConfig((prev) => ({
      ...prev,
      sections: prev.sections.map((s) =>
        s.id === section.id && s.customBlock
          ? { ...s, customBlock: { ...s.customBlock, ...patch } }
          : s
      ),
    }));
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <h3 className="text-sm font-extrabold text-[#0F172A] truncate">{section.title}</h3>
          <p className="text-[11px] text-[#64748B]">
            {t('Custom Section', 'কাস্টম সেকশন')} · {block.variant.replace('_', ' ')}
          </p>
        </div>
        <label className="flex items-center gap-2 min-h-[40px] px-3 rounded-xl bg-[#FCFBF8] border border-[#DCE0E6] text-xs font-bold text-[#0F172A] cursor-pointer shrink-0">
          <input
            type="checkbox"
            checked={section.visible}
            onChange={(e) =>
              updateConfig((prev) => ({
                ...prev,
                sections: prev.sections.map((s) =>
                  s.id === section.id ? { ...s, visible: e.target.checked } : s
                ),
              }))
            }
            className="w-4 h-4 accent-[#1E293B]"
          />
          <span>{t('Visible', 'দৃশ্যমান')}</span>
        </label>
      </div>

      {editMode === 'advanced' && (
        <SurfaceBackgroundEditor
          title={t('Section Background & Text Colors', 'সেকশন ব্যাকগ্রাউন্ড ও লেখার রঙ')}
          surface={block.surfaceBackground}
          onChange={(nextSurface) =>
            updateBlock({
              surfaceBackground: nextSurface,
              bgColor: nextSurface.solidColor,
            })
          }
          textColor={block.textColor}
          mutedTextColor={block.mutedTextColor || block.textColor}
          borderColor={block.borderColor}
          onColorsChange={(colors) =>
            updateBlock({
              ...(colors.textColor ? { textColor: colors.textColor } : {}),
              ...(colors.mutedTextColor ? { mutedTextColor: colors.mutedTextColor } : {}),
              ...(colors.borderColor ? { borderColor: colors.borderColor } : {}),
            })
          }
        />
      )}

      <div className="rounded-xl border border-[#DCE0E6] bg-[#FCFBF8] p-3.5 space-y-3">
        <span className="block text-xs font-extrabold text-[#0F172A]">
          {t('Section Content', 'সেকশনের লেখা ও ছবি')}
        </span>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <div>
            <label className="block text-[11px] font-bold text-[#1E293B] mb-1">
              {t('Heading (English)', 'শিরোনাম (ইংরেজি)')}
            </label>
            <input
              type="text"
              value={block.headingEn}
              onChange={(e) => updateBlock({ headingEn: e.target.value })}
              className="w-full min-h-[42px] px-3 py-2 bg-[#F6F4EF] border border-[#C5CBD4] rounded-xl text-xs text-[#0F172A]"
            />
          </div>
          <div>
            <label className="block text-[11px] font-bold text-[#1E293B] mb-1">
              {t('Heading (Bangla)', 'শিরোনাম (বাংলা)')}
            </label>
            <input
              type="text"
              value={block.headingBn}
              onChange={(e) => updateBlock({ headingBn: e.target.value })}
              className="w-full min-h-[42px] px-3 py-2 bg-[#F6F4EF] border border-[#C5CBD4] rounded-xl text-xs text-[#0F172A]"
            />
          </div>
          <div>
            <label className="block text-[11px] font-bold text-[#1E293B] mb-1">
              {t('Badge / Kicker (EN)', 'ছোট ট্যাগ (ইংরেজি)')}
            </label>
            <input
              type="text"
              value={block.badgeEn || ''}
              onChange={(e) => updateBlock({ badgeEn: e.target.value })}
              className="w-full min-h-[42px] px-3 py-2 bg-[#F6F4EF] border border-[#C5CBD4] rounded-xl text-xs text-[#0F172A]"
            />
          </div>
          <div>
            <label className="block text-[11px] font-bold text-[#1E293B] mb-1">
              {t('Badge / Kicker (BN)', 'ছোট ট্যাগ (বাংলা)')}
            </label>
            <input
              type="text"
              value={block.badgeBn || ''}
              onChange={(e) => updateBlock({ badgeBn: e.target.value })}
              className="w-full min-h-[42px] px-3 py-2 bg-[#F6F4EF] border border-[#C5CBD4] rounded-xl text-xs text-[#0F172A]"
            />
          </div>
        </div>

        {block.variant !== 'announcement_bar' && (
          <>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <div>
                <label className="block text-[11px] font-bold text-[#1E293B] mb-1">
                  {t('Body Copy (EN)', 'বিস্তারিত লেখা (ইংরেজি)')}
                </label>
                <textarea
                  rows={2}
                  value={block.bodyEn || ''}
                  onChange={(e) => updateBlock({ bodyEn: e.target.value })}
                  className="w-full px-3 py-2 bg-[#F6F4EF] border border-[#C5CBD4] rounded-xl text-xs text-[#0F172A]"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-[#1E293B] mb-1">
                  {t('Body Copy (BN)', 'বিস্তারিত লেখা (বাংলা)')}
                </label>
                <textarea
                  rows={2}
                  value={block.bodyBn || ''}
                  onChange={(e) => updateBlock({ bodyBn: e.target.value })}
                  className="w-full px-3 py-2 bg-[#F6F4EF] border border-[#C5CBD4] rounded-xl text-xs text-[#0F172A]"
                />
              </div>
            </div>

            {editMode === 'advanced' && (
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="block text-[11px] font-bold text-[#1E293B] mb-1">
                    {t('Padding', 'প্যাডিং')}
                  </label>
                  <select
                    value={block.paddingSize || 'standard'}
                    onChange={(e) =>
                      updateBlock({
                        paddingSize: e.target.value as 'compact' | 'standard' | 'spacious',
                      })
                    }
                    className="w-full min-h-[42px] px-2 py-2 bg-[#F6F4EF] border border-[#C5CBD4] rounded-xl text-xs"
                  >
                    <option value="compact">{t('Compact', 'কমপ্যাক্ট')}</option>
                    <option value="standard">{t('Standard', 'স্ট্যান্ডার্ড')}</option>
                    <option value="spacious">{t('Spacious', 'প্রশস্ত')}</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-[#1E293B] mb-1">
                    {t('Heading Size', 'শিরোনাম সাইজ')}
                  </label>
                  <select
                    value={block.headingSize || 'md'}
                    onChange={(e) =>
                      updateBlock({ headingSize: e.target.value as 'sm' | 'md' | 'lg' })
                    }
                    className="w-full min-h-[42px] px-2 py-2 bg-[#F6F4EF] border border-[#C5CBD4] rounded-xl text-xs"
                  >
                    <option value="sm">{t('Small', 'ছোট')}</option>
                    <option value="md">{t('Medium', 'মাঝারি')}</option>
                    <option value="lg">{t('Large', 'বড়')}</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-[#1E293B] mb-1">
                    {t('Alignment', 'অ্যালাইনমেন্ট')}
                  </label>
                  <select
                    value={block.textAlign}
                    onChange={(e) =>
                      updateBlock({ textAlign: e.target.value as 'left' | 'center' | 'right' })
                    }
                    className="w-full min-h-[42px] px-2 py-2 bg-[#F6F4EF] border border-[#C5CBD4] rounded-xl text-xs"
                  >
                    <option value="left">{t('Left', 'বাম')}</option>
                    <option value="center">{t('Center', 'মাঝে')}</option>
                    <option value="right">{t('Right', 'ডান')}</option>
                  </select>
                </div>
              </div>
            )}
          </>
        )}

        {(block.variant === 'image_banner' || block.variant === 'split_promo') && (
          <div className="space-y-2.5 pt-2.5 border-t border-[#DCE0E6]">
            <ImageUploadControl
              label={t('Featured Media Image', 'ব্যানার ছবি')}
              imageUrl={block.imageUrl}
              onChange={(url) => updateBlock({ imageUrl: url })}
            />
            {editMode === 'advanced' && (
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[11px] font-bold text-[#1E293B] mb-1">
                    {t('Image Height', 'ছবির উচ্চতা')}
                  </label>
                  <select
                    value={block.imageHeight || 'md'}
                    onChange={(e) =>
                      updateBlock({ imageHeight: e.target.value as 'sm' | 'md' | 'lg' })
                    }
                    className="w-full min-h-[42px] px-2.5 py-2 bg-[#F6F4EF] border border-[#C5CBD4] rounded-xl text-xs"
                  >
                    <option value="sm">{t('Compact', 'ছোট')}</option>
                    <option value="md">{t('Medium', 'মাঝারি')}</option>
                    <option value="lg">{t('Tall', 'বড়')}</option>
                  </select>
                </div>
                {block.variant === 'split_promo' && (
                  <div>
                    <label className="block text-[11px] font-bold text-[#1E293B] mb-1">
                      {t('Media Side', 'ছবির পাশ')}
                    </label>
                    <select
                      value={block.mediaPosition || 'left'}
                      onChange={(e) =>
                        updateBlock({ mediaPosition: e.target.value as 'left' | 'right' })
                      }
                      className="w-full min-h-[42px] px-2.5 py-2 bg-[#F6F4EF] border border-[#C5CBD4] rounded-xl text-xs"
                    >
                      <option value="left">{t('Image Left', 'বাম পাশে ছবি')}</option>
                      <option value="right">{t('Image Right', 'ডান পাশে ছবি')}</option>
                    </select>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {block.variant === 'featured_products' && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-2.5 border-t border-[#DCE0E6]">
            <div>
              <label className="block text-[11px] font-bold text-[#1E293B] mb-1">
                {t('Products Shown', 'কয়টি পণ্য দেখাবে')}
              </label>
              <select
                value={block.productLimit || 3}
                onChange={(e) => updateBlock({ productLimit: Number(e.target.value) })}
                className="w-full min-h-[42px] px-2.5 py-2 bg-[#F6F4EF] border border-[#C5CBD4] rounded-xl text-xs"
              >
                <option value={3}>{t('3 Products', '৩টি পণ্য')}</option>
                <option value={6}>{t('6 Products', '৬টি পণ্য')}</option>
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-bold text-[#1E293B] mb-1">
                {t('Filter Keyword (Optional)', 'ক্যাটাগরি ফিল্টার (ঐচ্ছিক)')}
              </label>
              <input
                type="text"
                value={block.productCategory || ''}
                onChange={(e) => updateBlock({ productCategory: e.target.value })}
                placeholder={t('e.g. Panjabi, Shirt', 'যেমন: Panjabi, Shirt')}
                className="w-full min-h-[42px] px-3 py-2 bg-[#F6F4EF] border border-[#C5CBD4] rounded-xl text-xs"
              />
            </div>
          </div>
        )}

        {/* Button Controls */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-2.5 border-t border-[#DCE0E6]">
          <div>
            <label className="block text-[11px] font-bold text-[#1E293B] mb-1">
              {t('Button Label (EN)', 'বাটন লেখা (ইংরেজি)')}
            </label>
            <input
              type="text"
              value={block.buttonLabelEn || ''}
              onChange={(e) => updateBlock({ buttonLabelEn: e.target.value })}
              className="w-full min-h-[42px] px-3 py-2 bg-[#F6F4EF] border border-[#C5CBD4] rounded-xl text-xs"
            />
          </div>
          <div>
            <label className="block text-[11px] font-bold text-[#1E293B] mb-1">
              {t('Button Label (BN)', 'বাটন লেখা (বাংলা)')}
            </label>
            <input
              type="text"
              value={block.buttonLabelBn || ''}
              onChange={(e) => updateBlock({ buttonLabelBn: e.target.value })}
              className="w-full min-h-[42px] px-3 py-2 bg-[#F6F4EF] border border-[#C5CBD4] rounded-xl text-xs"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-[11px] font-bold text-[#1E293B] mb-1">
              {t('Button Target', 'বাটনের গন্তব্য')}
            </label>
            <select
              value={block.buttonTargetType || 'tailoring'}
              onChange={(e) =>
                updateBlock({ buttonTargetType: e.target.value as NavTargetType })
              }
              className="w-full min-h-[42px] px-2.5 py-2 bg-[#F6F4EF] border border-[#C5CBD4] rounded-xl text-xs font-semibold"
            >
              {TARGET_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {t(opt.labelEn, opt.labelBn)}
                </option>
              ))}
            </select>
          </div>
          {block.buttonTargetType === 'custom_url' && (
            <div className="sm:col-span-2">
              <label className="block text-[11px] font-bold text-[#1E293B] mb-1">
                {t('Custom Link URL', 'কাস্টম লিংক')}
              </label>
              <input
                type="text"
                value={block.buttonCustomUrl || ''}
                onChange={(e) => updateBlock({ buttonCustomUrl: e.target.value })}
                placeholder="/ready-made?on_sale=true"
                className="w-full min-h-[42px] px-3 py-2 bg-[#F6F4EF] border border-[#C5CBD4] rounded-xl text-xs font-mono"
              />
            </div>
          )}
          {editMode === 'advanced' && (
            <>
              <ColorPickerField
                label={t('Button Background', 'বাটনের রঙ')}
                value={block.buttonBgColor || '#2C3A52'}
                onChange={(val) => updateBlock({ buttonBgColor: val })}
              />
              <ColorPickerField
                label={t('Button Text', 'বাটন লেখার রঙ')}
                value={block.buttonTextColor || '#FCFBF8'}
                onChange={(val) => updateBlock({ buttonTextColor: val })}
              />
            </>
          )}
        </div>
      </div>

      {/* Dynamic list items for Highlights / Testimonials / FAQs */}
      {block.variant === 'trust_highlights' && (
        <div className="rounded-xl border border-[#DCE0E6] bg-[#FCFBF8] p-3.5 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-extrabold text-[#0F172A]">
              {t('Highlight Metrics', 'সাফল্যের সংখ্যা')}
            </span>
            <button
              type="button"
              onClick={() =>
                updateBlock({
                  items: [
                    ...(block.items || []),
                    {
                      id: `m_${Date.now()}`,
                      value: '100%',
                      labelEn: 'New Highlight',
                      labelBn: 'নতুন বৈশিষ্ট্য',
                    },
                  ],
                })
              }
              className="min-h-[40px] px-3 py-1.5 rounded-xl bg-[#EFECE6] hover:bg-[#E2DFD7] text-[#0F172A] border border-[#DCE0E6] text-xs font-bold flex items-center gap-1 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" /> {t('Add Stat', 'যোগ করুন')}
            </button>
          </div>
          {(block.items || []).map((item, i) => (
            <div key={item.id} className="p-2.5 rounded-xl bg-[#F6F4EF] border border-[#DCE0E6] space-y-2">
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={item.value}
                  onChange={(e) =>
                    updateBlock({
                      items: (block.items || []).map((x, idx) =>
                        idx === i ? { ...x, value: e.target.value } : x
                      ),
                    })
                  }
                  className="w-24 min-h-[40px] px-2.5 py-1.5 bg-[#FCFBF8] border border-[#C5CBD4] rounded-lg text-xs font-bold font-mono"
                  placeholder={t('Value', 'মান')}
                />
                <input
                  type="text"
                  value={item.labelEn}
                  onChange={(e) =>
                    updateBlock({
                      items: (block.items || []).map((x, idx) =>
                        idx === i ? { ...x, labelEn: e.target.value } : x
                      ),
                    })
                  }
                  className="flex-1 min-h-[40px] px-2.5 py-1.5 bg-[#FCFBF8] border border-[#C5CBD4] rounded-lg text-xs"
                  placeholder={t('Label EN', 'শিরোনাম (ইংরেজি)')}
                />
                <ConfirmDeleteButton
                  compact
                  onConfirm={() =>
                    updateBlock({
                      items: (block.items || []).filter((_, idx) => idx !== i),
                    })
                  }
                />
              </div>
              <input
                type="text"
                value={item.labelBn}
                onChange={(e) =>
                  updateBlock({
                    items: (block.items || []).map((x, idx) =>
                      idx === i ? { ...x, labelBn: e.target.value } : x
                    ),
                  })
                }
                className="w-full min-h-[40px] px-2.5 py-1.5 bg-[#FCFBF8] border border-[#C5CBD4] rounded-lg text-xs"
                placeholder={t('Label BN', 'শিরোনাম (বাংলা)')}
              />
            </div>
          ))}
        </div>
      )}

      {block.variant === 'testimonials' && (
        <div className="rounded-xl border border-[#DCE0E6] bg-[#FCFBF8] p-3.5 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-extrabold text-[#0F172A]">
              {t('Customer Reviews', 'গ্রাহকের রিভিউ')}
            </span>
            <button
              type="button"
              onClick={() =>
                updateBlock({
                  testimonials: [
                    ...(block.testimonials || []),
                    {
                      id: `t_${Date.now()}`,
                      name: 'Customer Name',
                      roleEn: 'Dhaka',
                      roleBn: 'ঢাকা',
                      quoteEn: 'Great fitting and prompt delivery.',
                      quoteBn: 'অসাধারণ ফিটিং ও দ্রুত ডেলিভারি।',
                    },
                  ],
                })
              }
              className="min-h-[40px] px-3 py-1.5 rounded-xl bg-[#EFECE6] hover:bg-[#E2DFD7] text-[#0F172A] border border-[#DCE0E6] text-xs font-bold flex items-center gap-1 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" /> {t('Add Review', 'রিভিউ যোগ')}
            </button>
          </div>
          {(block.testimonials || []).map((item, i) => (
            <div key={item.id} className="p-2.5 rounded-xl bg-[#F6F4EF] border border-[#DCE0E6] space-y-2">
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={item.name}
                  onChange={(e) =>
                    updateBlock({
                      testimonials: (block.testimonials || []).map((x, idx) =>
                        idx === i ? { ...x, name: e.target.value } : x
                      ),
                    })
                  }
                  className="flex-1 min-h-[40px] px-2.5 py-1.5 bg-[#FCFBF8] border border-[#C5CBD4] rounded-lg text-xs font-bold"
                  placeholder={t('Customer Name', 'গ্রাহকের নাম')}
                />
                <ConfirmDeleteButton
                  compact
                  onConfirm={() =>
                    updateBlock({
                      testimonials: (block.testimonials || []).filter((_, idx) => idx !== i),
                    })
                  }
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                <input
                  type="text"
                  value={item.roleEn}
                  onChange={(e) =>
                    updateBlock({
                      testimonials: (block.testimonials || []).map((x, idx) =>
                        idx === i ? { ...x, roleEn: e.target.value } : x
                      ),
                    })
                  }
                  className="min-h-[40px] px-2.5 py-1.5 bg-[#FCFBF8] border border-[#C5CBD4] rounded-lg text-xs"
                  placeholder={t('City / Role (EN)', 'এলাকা (ইংরেজি)')}
                />
                <input
                  type="text"
                  value={item.roleBn}
                  onChange={(e) =>
                    updateBlock({
                      testimonials: (block.testimonials || []).map((x, idx) =>
                        idx === i ? { ...x, roleBn: e.target.value } : x
                      ),
                    })
                  }
                  className="min-h-[40px] px-2.5 py-1.5 bg-[#FCFBF8] border border-[#C5CBD4] rounded-lg text-xs"
                  placeholder={t('City / Role (BN)', 'এলাকা (বাংলা)')}
                />
              </div>
              <textarea
                rows={2}
                value={item.quoteEn}
                onChange={(e) =>
                  updateBlock({
                    testimonials: (block.testimonials || []).map((x, idx) =>
                      idx === i ? { ...x, quoteEn: e.target.value } : x
                    ),
                  })
                }
                className="w-full px-2.5 py-1.5 bg-[#FCFBF8] border border-[#C5CBD4] rounded-lg text-xs"
                placeholder={t('Review Quote (EN)', 'মতামত (ইংরেজি)')}
              />
              <textarea
                rows={2}
                value={item.quoteBn}
                onChange={(e) =>
                  updateBlock({
                    testimonials: (block.testimonials || []).map((x, idx) =>
                      idx === i ? { ...x, quoteBn: e.target.value } : x
                    ),
                  })
                }
                className="w-full px-2.5 py-1.5 bg-[#FCFBF8] border border-[#C5CBD4] rounded-lg text-xs"
                placeholder={t('Review Quote (BN)', 'মতামত (বাংলা)')}
              />
            </div>
          ))}
        </div>
      )}

      {block.variant === 'faq_accordion' && (
        <div className="rounded-xl border border-[#DCE0E6] bg-[#FCFBF8] p-3.5 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-extrabold text-[#0F172A]">
              {t('Q&A Items', 'প্রশ্নোত্তর')}
            </span>
            <button
              type="button"
              onClick={() =>
                updateBlock({
                  faqs: [
                    ...(block.faqs || []),
                    {
                      id: `f_${Date.now()}`,
                      questionEn: 'New question?',
                      questionBn: 'নতুন প্রশ্ন?',
                      answerEn: 'Detailed helpful answer.',
                      answerBn: 'বিস্তারিত উত্তর।',
                    },
                  ],
                })
              }
              className="min-h-[40px] px-3 py-1.5 rounded-xl bg-[#EFECE6] hover:bg-[#E2DFD7] text-[#0F172A] border border-[#DCE0E6] text-xs font-bold flex items-center gap-1 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" /> {t('Add Q&A', 'প্রশ্ন যোগ')}
            </button>
          </div>
          {(block.faqs || []).map((faq, i) => (
            <div key={faq.id} className="p-2.5 rounded-xl bg-[#F6F4EF] border border-[#DCE0E6] space-y-2">
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={faq.questionEn}
                  onChange={(e) =>
                    updateBlock({
                      faqs: (block.faqs || []).map((x, idx) =>
                        idx === i ? { ...x, questionEn: e.target.value } : x
                      ),
                    })
                  }
                  className="flex-1 min-h-[40px] px-2.5 py-1.5 bg-[#FCFBF8] border border-[#C5CBD4] rounded-lg text-xs font-bold"
                  placeholder={t('Question (EN)', 'প্রশ্ন (ইংরেজি)')}
                />
                <ConfirmDeleteButton
                  compact
                  onConfirm={() =>
                    updateBlock({
                      faqs: (block.faqs || []).filter((_, idx) => idx !== i),
                    })
                  }
                />
              </div>
              <input
                type="text"
                value={faq.questionBn}
                onChange={(e) =>
                  updateBlock({
                    faqs: (block.faqs || []).map((x, idx) =>
                      idx === i ? { ...x, questionBn: e.target.value } : x
                    ),
                  })
                }
                className="w-full min-h-[40px] px-2.5 py-1.5 bg-[#FCFBF8] border border-[#C5CBD4] rounded-lg text-xs"
                placeholder={t('Question (BN)', 'প্রশ্ন (বাংলা)')}
              />
              <textarea
                rows={2}
                value={faq.answerEn}
                onChange={(e) =>
                  updateBlock({
                    faqs: (block.faqs || []).map((x, idx) =>
                      idx === i ? { ...x, answerEn: e.target.value } : x
                    ),
                  })
                }
                className="w-full px-2.5 py-1.5 bg-[#FCFBF8] border border-[#C5CBD4] rounded-lg text-xs"
                placeholder={t('Answer (EN)', 'উত্তর (ইংরেজি)')}
              />
              <textarea
                rows={2}
                value={faq.answerBn}
                onChange={(e) =>
                  updateBlock({
                    faqs: (block.faqs || []).map((x, idx) =>
                      idx === i ? { ...x, answerBn: e.target.value } : x
                    ),
                  })
                }
                className="w-full px-2.5 py-1.5 bg-[#FCFBF8] border border-[#C5CBD4] rounded-lg text-xs"
                placeholder={t('Answer (BN)', 'উত্তর (বাংলা)')}
              />
            </div>
          ))}
        </div>
      )}

      {editMode === 'quick' && <QuickModeAppearanceHint onOpenAdvanced={onOpenAdvanced} />}
    </div>
  );
};
