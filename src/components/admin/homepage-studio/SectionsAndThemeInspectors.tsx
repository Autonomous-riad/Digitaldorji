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
import { HOMEPAGE_THEME_PRESETS } from '../../../utils/surfaceStyles';
import {
  ColorPickerField,
  ImageUploadControl,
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
  Trash2,
  Type,
} from 'lucide-react';

export const TARGET_OPTIONS: { value: NavTargetType; label: string }[] = [
  { value: 'home', label: 'Homepage (/)' },
  { value: 'tailoring', label: 'Custom Tailoring (/catalog)' },
  { value: 'fabrics', label: 'Fabric Store (/fabric-catalog)' },
  { value: 'clothes', label: 'Ready-Made Store (/ready-made)' },
  { value: 'accessories', label: 'Accessories Store (/accessories)' },
  { value: 'track', label: 'Order Tracking (/track-orders)' },
  { value: 'login', label: 'Customer Login (/login)' },
  { value: 'account', label: 'Customer Account (/account)' },
  { value: 'about', label: 'About Us (/about)' },
  { value: 'contact', label: 'Contact & Map (/contact)' },
  { value: 'custom_url', label: 'Custom Link / URL' },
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

const FONT_CHOICES: { value: FontChoice; label: string }[] = [
  { value: 'Plus Jakarta Sans', label: 'Plus Jakarta Sans (Clean Modern)' },
  { value: 'Playfair Display', label: 'Playfair Display (Luxury Serif)' },
  { value: 'Cormorant Garamond', label: 'Cormorant Garamond (Atelier Editorial)' },
  { value: 'Outfit', label: 'Outfit (Crisp Geometric)' },
  { value: 'DM Sans', label: 'DM Sans (Balanced Studio)' },
  { value: 'Cinzel', label: 'Cinzel (Classic Display)' },
  { value: 'Hind Siliguri', label: 'Hind Siliguri (Bilingual Clarity)' },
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
  label: string;
  desc: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  { variant: 'announcement_bar', label: 'Announcement Bar', desc: 'Slim promo banner + CTA', icon: Megaphone },
  { variant: 'featured_products', label: 'Product Showcase', desc: 'Live Ready-Made grid', icon: ShoppingBag },
  { variant: 'split_promo', label: 'Split Story & Photo', desc: 'Media + copy + CTA', icon: Layers },
  { variant: 'trust_highlights', label: 'Stats & Highlights', desc: '4-column metric strip', icon: Sparkles },
  { variant: 'testimonials', label: 'Testimonials', desc: 'Customer review cards', icon: MessageSquareQuote },
  { variant: 'faq_accordion', label: 'FAQ Accordion', desc: 'Expandable Q&A list', icon: HelpCircle },
  { variant: 'image_banner', label: 'Image Banner', desc: 'Wide banner + heading', icon: ImageIcon },
  { variant: 'text_card', label: 'Rich Text Card', desc: 'Centered text + button', icon: Type },
];

export const SectionsManagerPanel: React.FC<{
  config: HomepageCustomizationConfig;
  updateConfig: (fn: (prev: HomepageCustomizationConfig) => HomepageCustomizationConfig) => void;
  onSelectZone: (zone: StudioZoneId) => void;
}> = ({ config, updateConfig, onSelectZone }) => {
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
        <h3 className="text-sm font-extrabold text-slate-950 flex items-center gap-1.5">
          <Layout className="w-4 h-4 text-indigo-700" />
          <span>Homepage Section Layout & Order</span>
        </h3>
        <p className="text-[11px] text-slate-600 mt-0.5">
          Drag rows to reorder, toggle visibility, or click any section to customize it.
        </p>
      </div>

      <div className="space-y-2">
        {config.sections.map((sec, idx) => {
          const targetZone: StudioZoneId =
            sec.type === 'promo_slider'
              ? 'promo_slider'
              : sec.type === 'hero'
              ? 'hero'
              : sec.type === 'divisions'
              ? 'divisions'
              : sec.type === 'process_coverage'
              ? 'process_card'
              : `section:${sec.id}`;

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
              className={`rounded-xl border p-2.5 flex items-center justify-between gap-2 transition-colors ${
                sec.visible ? 'bg-white border-slate-200' : 'bg-slate-100 border-slate-200 opacity-65'
              }`}
            >
              <div className="flex items-center gap-2 min-w-0 flex-1">
                <GripVertical className="w-4 h-4 text-slate-400 shrink-0 cursor-grab" />
                <button
                  type="button"
                  onClick={() => onSelectZone(targetZone)}
                  className="text-left min-w-0 flex-1 cursor-pointer hover:text-indigo-700"
                >
                  <p className="text-xs font-extrabold text-slate-900 truncate">{sec.title}</p>
                  <p className="text-[10px] text-slate-500 font-medium">
                    {sec.type === 'custom_block'
                      ? `Custom · ${sec.customBlock?.variant.replace('_', ' ')}`
                      : `Core Module`}
                  </p>
                </button>
              </div>

              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  disabled={idx === 0}
                  onClick={() =>
                    updateConfig((prev) => ({
                      ...prev,
                      sections: reorderList(prev.sections, idx, idx - 1),
                    }))
                  }
                  className="p-1 rounded-md border border-slate-200 hover:bg-slate-100 disabled:opacity-30 cursor-pointer"
                  title="Move Up"
                >
                  <ArrowUp className="w-3 h-3" />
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
                  className="p-1 rounded-md border border-slate-200 hover:bg-slate-100 disabled:opacity-30 cursor-pointer"
                  title="Move Down"
                >
                  <ArrowDown className="w-3 h-3" />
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
                  className="p-1 rounded-md border border-slate-200 hover:bg-slate-100 cursor-pointer"
                  title={sec.visible ? 'Hide section' : 'Show section'}
                >
                  {sec.visible ? (
                    <Eye className="w-3.5 h-3.5 text-emerald-700" />
                  ) : (
                    <EyeOff className="w-3.5 h-3.5 text-slate-500" />
                  )}
                </button>
                {sec.type === 'custom_block' && (
                  <>
                    <button
                      type="button"
                      onClick={() => handleDuplicate(sec)}
                      className="p-1 rounded-md border border-slate-200 hover:bg-slate-100 cursor-pointer"
                      title="Duplicate section"
                    >
                      <Copy className="w-3 h-3 text-slate-700" />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        updateConfig((prev) => ({
                          ...prev,
                          sections: prev.sections.filter((s) => s.id !== sec.id),
                        }))
                      }
                      className="p-1 rounded-md border border-rose-200 text-rose-600 hover:bg-rose-50 cursor-pointer"
                      title="Delete section"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Add New Section Library */}
      <div className="pt-3 border-t border-slate-200 space-y-2.5">
        <div className="flex items-center gap-1.5 text-xs font-extrabold text-slate-900">
          <Plus className="w-3.5 h-3.5 text-indigo-700" />
          <span>Add New Custom Section</span>
        </div>
        <div className="grid grid-cols-2 gap-2">
          {SECTION_LIBRARY.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.variant}
                type="button"
                onClick={() => handleAdd(item.variant)}
                className="p-2.5 rounded-xl border border-slate-200 bg-white hover:border-indigo-400 hover:bg-indigo-50/40 text-left transition-all cursor-pointer space-y-0.5"
              >
                <div className="flex items-center gap-1.5 text-xs font-extrabold text-slate-900">
                  <Icon className="w-3.5 h-3.5 text-indigo-700 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </div>
                <p className="text-[11px] text-slate-500 leading-tight">{item.desc}</p>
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
}> = ({ config, updateConfig }) => {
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
        <h3 className="text-sm font-extrabold text-slate-950 flex items-center gap-1.5">
          <Palette className="w-4 h-4 text-indigo-700" />
          <span>Global Page Background, Typography & Sizing</span>
        </h3>
        <p className="text-[11px] text-slate-600 mt-0.5">
          Set the overall page background, font pairing, corner radius, and container layout.
        </p>
      </div>

      {/* Curated Theme Presets */}
      <div className="space-y-2">
        <span className="block text-[11px] font-bold text-slate-800">
          One-Click Storefront Theme Presets
        </span>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          {HOMEPAGE_THEME_PRESETS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              onClick={() => updateConfig((prev) => preset.apply(prev))}
              className="p-2.5 rounded-xl border border-slate-200 bg-white hover:border-indigo-400 text-left cursor-pointer transition-all space-y-1.5"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-extrabold text-slate-900">{preset.name}</span>
                <div className="flex items-center gap-1 shrink-0">
                  {preset.swatches.map((hex, i) => (
                    <span
                      key={i}
                      style={{ backgroundColor: hex }}
                      className="w-3.5 h-3.5 rounded-full border border-slate-300"
                    />
                  ))}
                </div>
              </div>
              <p className="text-[11px] text-slate-500 leading-tight">{preset.subtitle}</p>
            </button>
          ))}
        </div>
      </div>

      <SurfaceBackgroundEditor
        title="Page Shell Background"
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
      <div className="rounded-xl border border-slate-200 bg-white p-3.5 space-y-3">
        <span className="block text-xs font-extrabold text-slate-900">
          Typography & Layout Proportions
        </span>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <div>
            <label className="block text-[11px] font-bold text-slate-800 mb-1">
              Display / Heading Font
            </label>
            <select
              value={theme.headingFont || 'Plus Jakarta Sans'}
              onChange={(e) => updateTheme({ headingFont: e.target.value as FontChoice })}
              className="w-full p-2 bg-slate-50 border border-slate-300 rounded-lg text-xs font-semibold text-slate-900"
            >
              {FONT_CHOICES.map((f) => (
                <option key={f.value} value={f.value}>
                  {f.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-bold text-slate-800 mb-1">
              Body Copy Font
            </label>
            <select
              value={theme.bodyFont || 'Plus Jakarta Sans'}
              onChange={(e) => updateTheme({ bodyFont: e.target.value as FontChoice })}
              className="w-full p-2 bg-slate-50 border border-slate-300 rounded-lg text-xs font-semibold text-slate-900"
            >
              {FONT_CHOICES.map((f) => (
                <option key={f.value} value={f.value}>
                  {f.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-bold text-slate-800 mb-1">
              Card Corner Style
            </label>
            <select
              value={theme.cardRadius || 'lg'}
              onChange={(e) => updateTheme({ cardRadius: e.target.value as CardRadiusPreset })}
              className="w-full p-2 bg-slate-50 border border-slate-300 rounded-lg text-xs font-semibold text-slate-900"
            >
              <option value="sharp">Architectural Sharp (6px)</option>
              <option value="md">Refined Rounded (12px)</option>
              <option value="lg">Atelier Soft (16px)</option>
              <option value="xl">Generous Pill-Soft (24px)</option>
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-bold text-slate-800 mb-1">
              Section Vertical Rhythm
            </label>
            <select
              value={theme.sectionSpacing}
              onChange={(e) =>
                updateTheme({ sectionSpacing: e.target.value as 'compact' | 'standard' | 'spacious' })
              }
              className="w-full p-2 bg-slate-50 border border-slate-300 rounded-lg text-xs font-semibold text-slate-900"
            >
              <option value="compact">Compact</option>
              <option value="standard">Standard</option>
              <option value="spacious">Spacious</option>
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-bold text-slate-800 mb-1">
              Page Container Width
            </label>
            <select
              value={theme.containerWidth}
              onChange={(e) =>
                updateTheme({
                  containerWidth: e.target.value as 'max-w-6xl' | 'max-w-7xl' | 'max-w-full',
                })
              }
              className="w-full p-2 bg-slate-50 border border-slate-300 rounded-lg text-xs font-semibold text-slate-900"
            >
              <option value="max-w-6xl">Focused (1152px)</option>
              <option value="max-w-7xl">Standard Wide (1280px)</option>
              <option value="max-w-full">Full Bleed (100%)</option>
            </select>
          </div>

          <ColorPickerField
            label="Primary Brand Accent"
            value={theme.primaryAccentColor}
            onChange={(val) => updateTheme({ primaryAccentColor: val })}
          />
        </div>
      </div>
    </div>
  );
};

export const CustomSectionInspector: React.FC<{
  section: HomepageSectionEntry;
  config: HomepageCustomizationConfig;
  updateConfig: (fn: (prev: HomepageCustomizationConfig) => HomepageCustomizationConfig) => void;
}> = ({ section, updateConfig }) => {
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
        <div>
          <h3 className="text-sm font-extrabold text-slate-950">{section.title}</h3>
          <p className="text-[11px] text-slate-500">
            Variant: {block.variant.replace('_', ' ')}
          </p>
        </div>
        <label className="flex items-center gap-1.5 text-xs font-bold text-slate-800 cursor-pointer">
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
          />
          <span>Visible</span>
        </label>
      </div>

      <SurfaceBackgroundEditor
        title="Section Background & Text Colors"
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

      <div className="rounded-xl border border-slate-200 bg-white p-3.5 space-y-3">
        <span className="block text-xs font-extrabold text-slate-900">Content & Sizing</span>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <div>
            <label className="block text-[11px] font-bold text-slate-800 mb-1">
              Heading (English)
            </label>
            <input
              type="text"
              value={block.headingEn}
              onChange={(e) => updateBlock({ headingEn: e.target.value })}
              className="w-full p-2 bg-slate-50 border border-slate-300 rounded-lg text-xs"
            />
          </div>
          <div>
            <label className="block text-[11px] font-bold text-slate-800 mb-1">
              Heading (Bangla)
            </label>
            <input
              type="text"
              value={block.headingBn}
              onChange={(e) => updateBlock({ headingBn: e.target.value })}
              className="w-full p-2 bg-slate-50 border border-slate-300 rounded-lg text-xs"
            />
          </div>
          <div>
            <label className="block text-[11px] font-bold text-slate-800 mb-1">
              Badge / Kicker (EN)
            </label>
            <input
              type="text"
              value={block.badgeEn || ''}
              onChange={(e) => updateBlock({ badgeEn: e.target.value })}
              className="w-full p-2 bg-slate-50 border border-slate-300 rounded-lg text-xs"
            />
          </div>
          <div>
            <label className="block text-[11px] font-bold text-slate-800 mb-1">
              Badge / Kicker (BN)
            </label>
            <input
              type="text"
              value={block.badgeBn || ''}
              onChange={(e) => updateBlock({ badgeBn: e.target.value })}
              className="w-full p-2 bg-slate-50 border border-slate-300 rounded-lg text-xs"
            />
          </div>
        </div>

        {block.variant !== 'announcement_bar' && (
          <>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <div>
                <label className="block text-[11px] font-bold text-slate-800 mb-1">
                  Body Copy (EN)
                </label>
                <textarea
                  rows={2}
                  value={block.bodyEn || ''}
                  onChange={(e) => updateBlock({ bodyEn: e.target.value })}
                  className="w-full p-2 bg-slate-50 border border-slate-300 rounded-lg text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-800 mb-1">
                  Body Copy (BN)
                </label>
                <textarea
                  rows={2}
                  value={block.bodyBn || ''}
                  onChange={(e) => updateBlock({ bodyBn: e.target.value })}
                  className="w-full p-2 bg-slate-50 border border-slate-300 rounded-lg text-xs"
                />
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="block text-[11px] font-bold text-slate-800 mb-1">
                  Padding
                </label>
                <select
                  value={block.paddingSize || 'standard'}
                  onChange={(e) =>
                    updateBlock({
                      paddingSize: e.target.value as 'compact' | 'standard' | 'spacious',
                    })
                  }
                  className="w-full p-2 bg-slate-50 border border-slate-300 rounded-lg text-xs"
                >
                  <option value="compact">Compact</option>
                  <option value="standard">Standard</option>
                  <option value="spacious">Spacious</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-800 mb-1">
                  Heading Size
                </label>
                <select
                  value={block.headingSize || 'md'}
                  onChange={(e) =>
                    updateBlock({ headingSize: e.target.value as 'sm' | 'md' | 'lg' })
                  }
                  className="w-full p-2 bg-slate-50 border border-slate-300 rounded-lg text-xs"
                >
                  <option value="sm">Small</option>
                  <option value="md">Medium</option>
                  <option value="lg">Large</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-800 mb-1">
                  Alignment
                </label>
                <select
                  value={block.textAlign}
                  onChange={(e) =>
                    updateBlock({ textAlign: e.target.value as 'left' | 'center' | 'right' })
                  }
                  className="w-full p-2 bg-slate-50 border border-slate-300 rounded-lg text-xs"
                >
                  <option value="left">Left</option>
                  <option value="center">Center</option>
                  <option value="right">Right</option>
                </select>
              </div>
            </div>
          </>
        )}

        {(block.variant === 'image_banner' || block.variant === 'split_promo') && (
          <div className="space-y-2 pt-2 border-t border-slate-200">
            <ImageUploadControl
              label="Featured Media Image"
              imageUrl={block.imageUrl}
              onChange={(url) => updateBlock({ imageUrl: url })}
            />
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[11px] font-bold text-slate-800 mb-1">
                  Image Height
                </label>
                <select
                  value={block.imageHeight || 'md'}
                  onChange={(e) =>
                    updateBlock({ imageHeight: e.target.value as 'sm' | 'md' | 'lg' })
                  }
                  className="w-full p-2 bg-slate-50 border border-slate-300 rounded-lg text-xs"
                >
                  <option value="sm">Compact</option>
                  <option value="md">Medium</option>
                  <option value="lg">Tall</option>
                </select>
              </div>
              {block.variant === 'split_promo' && (
                <div>
                  <label className="block text-[11px] font-bold text-slate-800 mb-1">
                    Media Side
                  </label>
                  <select
                    value={block.mediaPosition || 'left'}
                    onChange={(e) =>
                      updateBlock({ mediaPosition: e.target.value as 'left' | 'right' })
                    }
                    className="w-full p-2 bg-slate-50 border border-slate-300 rounded-lg text-xs"
                  >
                    <option value="left">Image Left</option>
                    <option value="right">Image Right</option>
                  </select>
                </div>
              )}
            </div>
          </div>
        )}

        {block.variant === 'featured_products' && (
          <div className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-200">
            <div>
              <label className="block text-[11px] font-bold text-slate-800 mb-1">
                Products Shown
              </label>
              <select
                value={block.productLimit || 3}
                onChange={(e) => updateBlock({ productLimit: Number(e.target.value) })}
                className="w-full p-2 bg-slate-50 border border-slate-300 rounded-lg text-xs"
              >
                <option value={3}>3 Products</option>
                <option value={6}>6 Products</option>
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-800 mb-1">
                Filter Keyword (Optional)
              </label>
              <input
                type="text"
                value={block.productCategory || ''}
                onChange={(e) => updateBlock({ productCategory: e.target.value })}
                placeholder="e.g. Panjabi, Shirt"
                className="w-full p-2 bg-slate-50 border border-slate-300 rounded-lg text-xs"
              />
            </div>
          </div>
        )}

        {/* Button Controls */}
        <div className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-200">
          <div>
            <label className="block text-[11px] font-bold text-slate-800 mb-1">
              Button Label (EN)
            </label>
            <input
              type="text"
              value={block.buttonLabelEn || ''}
              onChange={(e) => updateBlock({ buttonLabelEn: e.target.value })}
              className="w-full p-2 bg-slate-50 border border-slate-300 rounded-lg text-xs"
            />
          </div>
          <div>
            <label className="block text-[11px] font-bold text-slate-800 mb-1">
              Button Target
            </label>
            <select
              value={block.buttonTargetType || 'tailoring'}
              onChange={(e) =>
                updateBlock({ buttonTargetType: e.target.value as NavTargetType })
              }
              className="w-full p-2 bg-slate-50 border border-slate-300 rounded-lg text-xs"
            >
              {TARGET_OPTIONS.map((t) => (
                <option key={t.value} value={t.value}>
                  {t.label}
                </option>
              ))}
            </select>
          </div>
          <ColorPickerField
            label="Button Background"
            value={block.buttonBgColor || '#2C3A52'}
            onChange={(val) => updateBlock({ buttonBgColor: val })}
          />
          <ColorPickerField
            label="Button Text"
            value={block.buttonTextColor || '#FCFBF8'}
            onChange={(val) => updateBlock({ buttonTextColor: val })}
          />
        </div>
      </div>

      {/* Dynamic list items for Highlights / Testimonials / FAQs */}
      {block.variant === 'trust_highlights' && (
        <div className="rounded-xl border border-slate-200 bg-white p-3.5 space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-extrabold text-slate-900">Highlight Metrics</span>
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
              className="px-2 py-1 rounded-lg bg-indigo-50 text-indigo-800 text-[11px] font-bold flex items-center gap-1 cursor-pointer"
            >
              <Plus className="w-3 h-3" /> Add Stat
            </button>
          </div>
          {(block.items || []).map((item, i) => (
            <div key={item.id} className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 space-y-2">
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
                  className="w-24 p-1.5 bg-white border border-slate-300 rounded text-xs font-bold font-mono"
                  placeholder="Value"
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
                  className="flex-1 p-1.5 bg-white border border-slate-300 rounded text-xs"
                  placeholder="Label EN"
                />
                <button
                  type="button"
                  onClick={() =>
                    updateBlock({
                      items: (block.items || []).filter((_, idx) => idx !== i),
                    })
                  }
                  className="p-1 text-rose-600 hover:bg-rose-50 rounded cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {block.variant === 'testimonials' && (
        <div className="rounded-xl border border-slate-200 bg-white p-3.5 space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-extrabold text-slate-900">Customer Reviews</span>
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
              className="px-2 py-1 rounded-lg bg-indigo-50 text-indigo-800 text-[11px] font-bold flex items-center gap-1 cursor-pointer"
            >
              <Plus className="w-3 h-3" /> Add Review
            </button>
          </div>
          {(block.testimonials || []).map((item, i) => (
            <div key={item.id} className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 space-y-1.5">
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
                  className="flex-1 p-1.5 bg-white border border-slate-300 rounded text-xs font-bold"
                  placeholder="Name"
                />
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
                  className="flex-1 p-1.5 bg-white border border-slate-300 rounded text-xs"
                  placeholder="City / Role"
                />
                <button
                  type="button"
                  onClick={() =>
                    updateBlock({
                      testimonials: (block.testimonials || []).filter((_, idx) => idx !== i),
                    })
                  }
                  className="p-1 text-rose-600 hover:bg-rose-50 rounded cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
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
                className="w-full p-1.5 bg-white border border-slate-300 rounded text-xs"
                placeholder="Quote EN"
              />
            </div>
          ))}
        </div>
      )}

      {block.variant === 'faq_accordion' && (
        <div className="rounded-xl border border-slate-200 bg-white p-3.5 space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-extrabold text-slate-900">Q&A Items</span>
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
              className="px-2 py-1 rounded-lg bg-indigo-50 text-indigo-800 text-[11px] font-bold flex items-center gap-1 cursor-pointer"
            >
              <Plus className="w-3 h-3" /> Add Q&A
            </button>
          </div>
          {(block.faqs || []).map((faq, i) => (
            <div key={faq.id} className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 space-y-1.5">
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
                  className="flex-1 p-1.5 bg-white border border-slate-300 rounded text-xs font-bold"
                  placeholder="Question EN"
                />
                <button
                  type="button"
                  onClick={() =>
                    updateBlock({
                      faqs: (block.faqs || []).filter((_, idx) => idx !== i),
                    })
                  }
                  className="p-1 text-rose-600 hover:bg-rose-50 rounded cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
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
                className="w-full p-1.5 bg-white border border-slate-300 rounded text-xs"
                placeholder="Answer EN"
              />
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
