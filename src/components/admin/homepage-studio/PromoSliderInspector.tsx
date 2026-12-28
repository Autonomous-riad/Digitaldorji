import React, { useState } from 'react';
import {
  HomepageCustomizationConfig,
  NavTargetType,
  PROMO_SLIDE_TYPE_PRESETS,
  PromoBannerSlideConfig,
  PromoBannerSlideType,
  PromoSliderConfig,
} from '../../../data/defaultHomepageConfig';
import { useTailor } from '../../../context/TailorContext';
import {
  ColorPickerField,
  ConfirmDeleteButton,
  QuickModeAppearanceHint,
  StudioEditMode,
} from './BuilderControls';
import { reorderList, TARGET_OPTIONS } from './SectionsAndThemeInspectors';
import {
  ArrowDown,
  ArrowUp,
  ChevronDown,
  ChevronUp,
  Copy,
  Eye,
  EyeOff,
  Megaphone,
  Plus,
} from 'lucide-react';

const INTERVAL_OPTIONS = [2, 2.5, 3, 4, 5];

const SLIDE_TYPE_LIST: PromoBannerSlideType[] = [
  'offer',
  'new_items',
  'clearance',
  'announcement',
];

const QUICK_DESTINATION_PRESETS: {
  id: string;
  labelEn: string;
  labelBn: string;
  targetType: NavTargetType;
  customUrl?: string;
}[] = [
  {
    id: 'on_sale',
    labelEn: 'Ready-Made: On Sale Offers',
    labelBn: 'রেডিমেড: ছাড়ের অফার',
    targetType: 'custom_url',
    customUrl: '/ready-made?on_sale=true',
  },
  {
    id: 'newest',
    labelEn: 'Ready-Made: New Arrivals',
    labelBn: 'রেডিমেড: নতুন কালেকশন',
    targetType: 'custom_url',
    customUrl: '/ready-made?sort=newest',
  },
  {
    id: 'clearance',
    labelEn: 'Ready-Made: Clearance (Lowest Price)',
    labelBn: 'রেডিমেড: ক্লিয়ারেন্স সেল',
    targetType: 'custom_url',
    customUrl: '/ready-made?on_sale=true&sort=price_asc',
  },
  {
    id: 'acc_sale',
    labelEn: 'Others: On Sale',
    labelBn: 'অন্যান্য: ছাড়ের পণ্য',
    targetType: 'custom_url',
    customUrl: '/accessories?on_sale=true',
  },
  {
    id: 'acc_new',
    labelEn: 'Others: New Arrivals',
    labelBn: 'অন্যান্য: নতুন পণ্য',
    targetType: 'custom_url',
    customUrl: '/accessories?sort=newest',
  },
];

function createSlideFromType(type: PromoBannerSlideType): PromoBannerSlideConfig {
  const preset = PROMO_SLIDE_TYPE_PRESETS[type];
  const id = `promo_${type}_${Date.now()}`;

  if (type === 'offer') {
    return {
      id,
      type,
      visible: true,
      badgeEn: preset.badgeEn,
      badgeBn: preset.badgeBn,
      titleEn: 'Special Offer — Save on Selected Styles Today',
      titleBn: 'বিশেষ অফার — নির্বাচিত পোশাকে আকর্ষণীয় ছাড়',
      subtitleEn: 'Limited-time savings available online.',
      subtitleBn: 'সীমিত সময়ের বিশেষ ডিসকাউন্ট চলছে।',
      ctaLabelEn: 'Shop Offers',
      ctaLabelBn: 'অফার দেখুন',
      targetType: 'custom_url',
      customUrl: '/ready-made?on_sale=true',
      bgFrom: preset.bgFrom,
      bgTo: preset.bgTo,
      textColor: preset.textColor,
      badgeBgColor: preset.badgeBgColor,
      badgeTextColor: preset.badgeTextColor,
      ctaBgColor: preset.ctaBgColor,
      ctaTextColor: preset.ctaTextColor,
    };
  }

  if (type === 'new_items') {
    return {
      id,
      type,
      visible: true,
      badgeEn: preset.badgeEn,
      badgeBn: preset.badgeBn,
      titleEn: 'Just Dropped — Explore Our Newest Arrivals',
      titleBn: 'নতুন কালেকশন এসেছে — সর্বশেষ ডিজাইন দেখুন',
      subtitleEn: 'Fresh fabrics, ready-made wear, and others.',
      subtitleBn: 'নতুন কাপড়, রেডিমেড পোশাক ও অন্যান্য পণ্য দেখুন।',
      ctaLabelEn: 'View New Items',
      ctaLabelBn: 'নতুন আইটেম',
      targetType: 'custom_url',
      customUrl: '/ready-made?sort=newest',
      bgFrom: preset.bgFrom,
      bgTo: preset.bgTo,
      textColor: preset.textColor,
      badgeBgColor: preset.badgeBgColor,
      badgeTextColor: preset.badgeTextColor,
      ctaBgColor: preset.ctaBgColor,
      ctaTextColor: preset.ctaTextColor,
    };
  }

  if (type === 'clearance') {
    return {
      id,
      type,
      visible: true,
      badgeEn: preset.badgeEn,
      badgeBn: preset.badgeBn,
      titleEn: 'Clearance Sale — Final Pieces at Reduced Prices',
      titleBn: 'ক্লিয়ারেন্স সেল — শেষ স্টকে বিশেষ ছাড়',
      subtitleEn: 'Limited sizes left — order before stock runs out.',
      subtitleBn: 'সীমিত সাইজ বাকি — স্টক শেষ হওয়ার আগেই অর্ডার করুন।',
      ctaLabelEn: 'Clearance Deals',
      ctaLabelBn: 'সেল দেখুন',
      targetType: 'custom_url',
      customUrl: '/ready-made?on_sale=true&sort=price_asc',
      bgFrom: preset.bgFrom,
      bgTo: preset.bgTo,
      textColor: preset.textColor,
      badgeBgColor: preset.badgeBgColor,
      badgeTextColor: preset.badgeTextColor,
      ctaBgColor: preset.ctaBgColor,
      ctaTextColor: preset.ctaTextColor,
    };
  }

  return {
    id,
    type: 'announcement',
    visible: true,
    badgeEn: preset.badgeEn,
    badgeBn: preset.badgeBn,
    titleEn: 'Custom Tailoring Bookings Open — Free 3km Pickup',
    titleBn: 'কাস্টম সেলাই বুকিং চলছে — ৩ কি.মি. এলাকায় ফ্রি পিকআপ',
    subtitleEn: 'Book doorstep pickup or visit our Oxygen atelier.',
    subtitleBn: 'বাসা থেকে কাপড় পিকআপ বুক করুন অথবা আমাদের স্টোরে আসুন।',
    ctaLabelEn: 'Order Tailoring',
    ctaLabelBn: 'সেলাই অর্ডার',
    targetType: 'tailoring',
    bgFrom: preset.bgFrom,
    bgTo: preset.bgTo,
    textColor: preset.textColor,
    badgeBgColor: preset.badgeBgColor,
    badgeTextColor: preset.badgeTextColor,
    ctaBgColor: preset.ctaBgColor,
    ctaTextColor: preset.ctaTextColor,
  };
}

export const PromoSliderInspector: React.FC<{
  config: HomepageCustomizationConfig;
  updateConfig: (fn: (prev: HomepageCustomizationConfig) => HomepageCustomizationConfig) => void;
  editMode?: StudioEditMode;
  onOpenAdvanced?: () => void;
}> = ({ config, updateConfig, editMode = 'quick', onOpenAdvanced }) => {
  const { t } = useTailor();
  const slider = config.promoSlider;
  const [expandedId, setExpandedId] = useState<string | null>(
    slider.slides[0]?.id || null
  );

  const updateSlider = (patch: Partial<PromoSliderConfig>) => {
    updateConfig((prev) => ({
      ...prev,
      promoSlider: { ...prev.promoSlider, ...patch },
    }));
  };

  const updateSlide = (slideId: string, patch: Partial<PromoBannerSlideConfig>) => {
    updateConfig((prev) => ({
      ...prev,
      promoSlider: {
        ...prev.promoSlider,
        slides: prev.promoSlider.slides.map((s) =>
          s.id === slideId ? { ...s, ...patch } : s
        ),
      },
    }));
  };

  const handleAddSlide = (type: PromoBannerSlideType) => {
    const newSlide = createSlideFromType(type);
    updateConfig((prev) => ({
      ...prev,
      promoSlider: {
        ...prev.promoSlider,
        enabled: true,
        slides: [...prev.promoSlider.slides, newSlide],
      },
    }));
    setExpandedId(newSlide.id);
  };

  const handleDuplicateSlide = (slide: PromoBannerSlideConfig) => {
    const copy: PromoBannerSlideConfig = {
      ...slide,
      id: `promo_${slide.type}_${Date.now()}`,
      titleEn: `${slide.titleEn} (Copy)`,
      titleBn: `${slide.titleBn} (কপি)`,
    };
    updateConfig((prev) => ({
      ...prev,
      promoSlider: {
        ...prev.promoSlider,
        slides: [...prev.promoSlider.slides, copy],
      },
    }));
    setExpandedId(copy.id);
  };

  const handleDeleteSlide = (slideId: string) => {
    updateConfig((prev) => ({
      ...prev,
      promoSlider: {
        ...prev.promoSlider,
        slides: prev.promoSlider.slides.filter((s) => s.id !== slideId),
      },
    }));
    if (expandedId === slideId) setExpandedId(null);
  };

  const handleApplyTypePreset = (slideId: string, nextType: PromoBannerSlideType) => {
    const preset = PROMO_SLIDE_TYPE_PRESETS[nextType];
    updateSlide(slideId, {
      type: nextType,
      badgeEn: preset.badgeEn,
      badgeBn: preset.badgeBn,
      bgFrom: preset.bgFrom,
      bgTo: preset.bgTo,
      textColor: preset.textColor,
      badgeBgColor: preset.badgeBgColor,
      badgeTextColor: preset.badgeTextColor,
      ctaBgColor: preset.ctaBgColor,
      ctaTextColor: preset.ctaTextColor,
    });
  };

  return (
    <div className="space-y-4">
      <div>
        <h3 className="text-sm font-extrabold text-[#0F172A] flex items-center gap-1.5">
          <Megaphone className="w-4 h-4 text-[#1E293B]" />
          <span>{t('Promotional Banner Slider', 'প্রমোশনাল ব্যানার স্লাইডার')}</span>
        </h3>
        <p className="text-xs text-[#475569] mt-0.5">
          {t(
            'Auto-sliding homepage banner bar for Offers, New Items, and Clearance Sales.',
            'অফার, নতুন আইটেম ও ক্লিয়ারেন্স সেলের জন্য অটো-স্লাইডিং হোমপেজ ব্যানার বার।'
          )}
        </p>
      </div>

      {/* Global Slider Controls */}
      <div className="bg-[#FCFBF8] rounded-xl border border-[#DCE0E6] p-3.5 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div>
            <p className="text-xs font-bold text-[#0F172A]">
              {t('Show Banner Bar on Homepage', 'হোমপেজে ব্যানার বার দেখান')}
            </p>
            <p className="text-[11px] text-[#64748B]">
              {t('Toggle the entire promotional slider on or off', 'পুরো প্রমোশনাল স্লাইডার চালু বা বন্ধ করুন')}
            </p>
          </div>
          <button
            type="button"
            onClick={() => updateSlider({ enabled: !slider.enabled })}
            className={`min-h-[44px] px-4 py-1.5 rounded-xl text-xs font-bold transition-colors cursor-pointer shrink-0 ${
              slider.enabled
                ? 'bg-emerald-700 text-white'
                : 'bg-[#EFECE6] text-[#334155] border border-[#C5CBD4]'
            }`}
          >
            {slider.enabled ? t('Active', 'চালু') : t('Hidden', 'বন্ধ')}
          </button>
        </div>

        <div className="pt-2.5 border-t border-[#DCE0E6] grid grid-cols-1 sm:grid-cols-2 gap-2">
          <label className="flex items-center justify-between gap-2 min-h-[44px] bg-[#F6F4EF] px-3 py-2 rounded-xl border border-[#DCE0E6] cursor-pointer">
            <span className="text-xs font-semibold text-[#1E293B]">
              {t('Auto-Slide', 'অটো-স্লাইড')}
            </span>
            <input
              type="checkbox"
              checked={slider.autoPlay}
              onChange={(e) => updateSlider({ autoPlay: e.target.checked })}
              className="w-4 h-4 accent-[#1E293B] cursor-pointer"
            />
          </label>

          <label className="flex items-center justify-between gap-2 min-h-[44px] bg-[#F6F4EF] px-3 py-2 rounded-xl border border-[#DCE0E6] cursor-pointer">
            <span className="text-xs font-semibold text-[#1E293B]">
              {t('Show Arrows', 'তীর চিহ্ন দেখান')}
            </span>
            <input
              type="checkbox"
              checked={slider.showArrows}
              onChange={(e) => updateSlider({ showArrows: e.target.checked })}
              className="w-4 h-4 accent-[#1E293B] cursor-pointer"
            />
          </label>

          <label className="flex items-center justify-between gap-2 min-h-[44px] bg-[#F6F4EF] px-3 py-2 rounded-xl border border-[#DCE0E6] cursor-pointer sm:col-span-2">
            <span className="text-xs font-semibold text-[#1E293B]">
              {t('Show Slide Indicator Dots', 'স্লাইড ডট ইন্ডিকেটর দেখান')}
            </span>
            <input
              type="checkbox"
              checked={slider.showDots}
              onChange={(e) => updateSlider({ showDots: e.target.checked })}
              className="w-4 h-4 accent-[#1E293B] cursor-pointer"
            />
          </label>
        </div>

        {/* Slide Speed Selector */}
        {slider.autoPlay && (
          <div className="pt-2.5 border-t border-[#DCE0E6] space-y-1.5">
            <p className="text-xs font-bold text-[#1E293B]">
              {t('Auto-Slide Interval', 'স্লাইড পরিবর্তনের সময়')}
            </p>
            <div className="grid grid-cols-5 gap-1.5">
              {INTERVAL_OPTIONS.map((sec) => {
                const isSelected = Math.abs(slider.intervalSeconds - sec) < 0.05;
                return (
                  <button
                    key={sec}
                    type="button"
                    onClick={() => updateSlider({ intervalSeconds: sec })}
                    className={`min-h-[40px] rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-[#1E293B] text-[#FCFBF8] border-[#1E293B]'
                        : 'bg-[#F6F4EF] text-[#334155] border-[#DCE0E6] hover:bg-[#EFECE6]'
                    }`}
                  >
                    {sec}s
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Add Slide Preset Buttons */}
      <div className="bg-[#FCFBF8] rounded-xl border border-[#DCE0E6] p-3.5 space-y-2.5">
        <p className="text-xs font-bold text-[#0F172A]">
          {t('Add New Banner Slide', 'নতুন ব্যানার স্লাইড যোগ করুন')}
        </p>
        <div className="grid grid-cols-2 gap-2">
          {SLIDE_TYPE_LIST.map((type) => {
            const preset = PROMO_SLIDE_TYPE_PRESETS[type];
            return (
              <button
                key={type}
                type="button"
                onClick={() => handleAddSlide(type)}
                className="min-h-[44px] px-3 py-2 rounded-xl border border-[#DCE0E6] bg-[#F6F4EF] hover:bg-[#EFECE6] text-xs font-bold text-[#0F172A] flex items-center gap-2 cursor-pointer transition-colors"
              >
                <span
                  className="w-3 h-3 rounded-full shrink-0"
                  style={{ backgroundColor: preset.bgFrom }}
                />
                <Plus className="w-3.5 h-3.5 text-[#475569] shrink-0" />
                <span className="truncate">{t(preset.labelEn, preset.labelBn)}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Slides List */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between">
          <p className="text-xs font-bold text-[#0F172A]">
            {t('Banner Slides', 'ব্যানার স্লাইডসমূহ')} ({slider.slides.length})
          </p>
          <p className="text-[11px] font-semibold text-[#475569]">
            {slider.slides.filter((s) => s.visible).length}{' '}
            {t('visible', 'টি চালু')}
          </p>
        </div>

        {slider.slides.length === 0 && (
          <div className="bg-[#FCFBF8] rounded-xl border border-dashed border-[#C5CBD4] p-4 text-center text-xs text-[#475569]">
            {t(
              'No banner slides yet. Use the buttons above to add an Offer, New Items, or Clearance slide.',
              'এখনো কোনো স্লাইড নেই। উপরের বাটন থেকে অফার, নতুন আইটেম বা ক্লিয়ারেন্স স্লাইড যোগ করুন।'
            )}
          </div>
        )}

        {slider.slides.map((slide, idx) => {
          const isExpanded = expandedId === slide.id;
          const preset = PROMO_SLIDE_TYPE_PRESETS[slide.type] || PROMO_SLIDE_TYPE_PRESETS.offer;

          return (
            <div
              key={slide.id}
              className={`rounded-xl border transition-colors overflow-hidden ${
                slide.visible
                  ? 'bg-[#FCFBF8] border-[#DCE0E6]'
                  : 'bg-[#EFECE6] border-[#DCE0E6] opacity-75'
              }`}
            >
              {/* Slide Summary Header */}
              <div className="p-2.5 space-y-2">
                <button
                  type="button"
                  onClick={() => setExpandedId(isExpanded ? null : slide.id)}
                  className="w-full flex items-center justify-between gap-2 text-left cursor-pointer min-h-[44px]"
                >
                  <div className="flex items-center gap-2.5 min-w-0 flex-1">
                    <span
                      className="w-4 h-4 rounded-full shrink-0 border border-black/15"
                      style={{ background: `linear-gradient(135deg, ${slide.bgFrom}, ${slide.bgTo})` }}
                    />
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-extrabold text-[#0F172A] truncate">
                        {t(slide.badgeEn || preset.labelEn, slide.badgeBn || preset.labelBn)}:{' '}
                        {t(slide.titleEn, slide.titleBn)}
                      </p>
                      <p className="text-[11px] text-[#64748B] truncate">
                        {isExpanded
                          ? t('Tap to collapse', 'বন্ধ করতে ট্যাপ করুন')
                          : t('Tap to edit text & link', 'লেখা ও লিংক এডিট করতে ট্যাপ করুন')}
                      </p>
                    </div>
                  </div>
                  <span className="w-8 h-8 rounded-lg bg-[#F6F4EF] border border-[#DCE0E6] flex items-center justify-center shrink-0">
                    {isExpanded ? (
                      <ChevronUp className="w-4 h-4 text-[#1E293B]" />
                    ) : (
                      <ChevronDown className="w-4 h-4 text-[#1E293B]" />
                    )}
                  </span>
                </button>

                <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-[#EFECE6]">
                  <button
                    type="button"
                    disabled={idx === 0}
                    onClick={() =>
                      updateSlider({ slides: reorderList(slider.slides, idx, idx - 1) })
                    }
                    className="min-h-[40px] min-w-[40px] rounded-lg border border-[#DCE0E6] bg-[#F6F4EF] hover:bg-[#EFECE6] disabled:opacity-30 inline-flex items-center justify-center cursor-pointer"
                    title={t('Move Up', 'উপরে নিন')}
                    aria-label={t('Move Up', 'উপরে নিন')}
                  >
                    <ArrowUp className="w-4 h-4 text-[#1E293B]" />
                  </button>
                  <button
                    type="button"
                    disabled={idx === slider.slides.length - 1}
                    onClick={() =>
                      updateSlider({ slides: reorderList(slider.slides, idx, idx + 1) })
                    }
                    className="min-h-[40px] min-w-[40px] rounded-lg border border-[#DCE0E6] bg-[#F6F4EF] hover:bg-[#EFECE6] disabled:opacity-30 inline-flex items-center justify-center cursor-pointer"
                    title={t('Move Down', 'নিচে নিন')}
                    aria-label={t('Move Down', 'নিচে নিন')}
                  >
                    <ArrowDown className="w-4 h-4 text-[#1E293B]" />
                  </button>
                  <button
                    type="button"
                    onClick={() => updateSlide(slide.id, { visible: !slide.visible })}
                    className="min-h-[40px] px-2.5 rounded-lg border border-[#DCE0E6] bg-[#F6F4EF] hover:bg-[#EFECE6] inline-flex items-center gap-1.5 text-[11px] font-bold text-[#1E293B] cursor-pointer"
                    title={slide.visible ? t('Hide Slide', 'লুকান') : t('Show Slide', 'দেখান')}
                  >
                    {slide.visible ? (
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
                  <button
                    type="button"
                    onClick={() => handleDuplicateSlide(slide)}
                    className="min-h-[40px] min-w-[40px] rounded-lg border border-[#DCE0E6] bg-[#F6F4EF] hover:bg-[#EFECE6] inline-flex items-center justify-center cursor-pointer"
                    title={t('Duplicate Slide', 'কপি করুন')}
                    aria-label={t('Duplicate Slide', 'কপি করুন')}
                  >
                    <Copy className="w-4 h-4 text-[#334155]" />
                  </button>
                  <div className="ml-auto">
                    <ConfirmDeleteButton
                      compact
                      onConfirm={() => handleDeleteSlide(slide.id)}
                      title={t('Delete Slide', 'স্লাইড মুছে ফেলুন')}
                    />
                  </div>
                </div>
              </div>

              {/* Expanded Slide Form */}
              {isExpanded && (
                <div className="p-3.5 pt-3 border-t border-[#DCE0E6] bg-[#F6F4EF]/70 space-y-3">
                  {/* Banner Type Selector */}
                  <div className="space-y-1.5">
                    <label className="block text-[11px] font-bold text-[#1E293B]">
                      {t('Banner Category Preset', 'ব্যানার ক্যাটাগরি ও রঙের প্রিসেট')}
                    </label>
                    <div className="grid grid-cols-2 gap-1.5">
                      {SLIDE_TYPE_LIST.map((typeKey) => {
                        const tp = PROMO_SLIDE_TYPE_PRESETS[typeKey];
                        const active = slide.type === typeKey;
                        return (
                          <button
                            key={typeKey}
                            type="button"
                            onClick={() => handleApplyTypePreset(slide.id, typeKey)}
                            className={`min-h-[40px] px-2.5 py-1.5 rounded-xl text-xs font-bold border flex items-center gap-1.5 cursor-pointer transition-colors ${
                              active
                                ? 'bg-[#1E293B] text-[#FCFBF8] border-[#1E293B]'
                                : 'bg-[#FCFBF8] text-[#334155] border-[#DCE0E6] hover:bg-[#EFECE6]'
                            }`}
                          >
                            <span
                              className="w-2.5 h-2.5 rounded-full shrink-0 border border-white/40"
                              style={{ backgroundColor: tp.bgFrom }}
                            />
                            <span className="truncate">{t(tp.labelEn, tp.labelBn)}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Category Tag (EN/BN) */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[11px] font-bold text-[#1E293B] mb-1">
                        {t('Category Tag (EN)', 'ক্যাটাগরি ট্যাগ (ইংরেজি)')}
                      </label>
                      <input
                        type="text"
                        value={slide.badgeEn}
                        onChange={(e) => updateSlide(slide.id, { badgeEn: e.target.value })}
                        className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#C5CBD4] bg-[#FCFBF8] text-xs text-[#0F172A]"
                        placeholder="Special Offer"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-[#1E293B] mb-1">
                        {t('Category Tag (BN)', 'ক্যাটাগরি ট্যাগ (বাংলা)')}
                      </label>
                      <input
                        type="text"
                        value={slide.badgeBn}
                        onChange={(e) => updateSlide(slide.id, { badgeBn: e.target.value })}
                        className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#C5CBD4] bg-[#FCFBF8] text-xs text-[#0F172A]"
                        placeholder="বিশেষ অফার"
                      />
                    </div>
                  </div>

                  {/* Headline (EN/BN) */}
                  <div className="space-y-2">
                    <div>
                      <label className="block text-[11px] font-bold text-[#1E293B] mb-1">
                        {t('Headline (EN)', 'শিরোনাম (ইংরেজি)')}
                      </label>
                      <input
                        type="text"
                        value={slide.titleEn}
                        onChange={(e) => updateSlide(slide.id, { titleEn: e.target.value })}
                        className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#C5CBD4] bg-[#FCFBF8] text-xs text-[#0F172A]"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-[#1E293B] mb-1">
                        {t('Headline (BN)', 'শিরোনাম (বাংলা)')}
                      </label>
                      <input
                        type="text"
                        value={slide.titleBn}
                        onChange={(e) => updateSlide(slide.id, { titleBn: e.target.value })}
                        className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#C5CBD4] bg-[#FCFBF8] text-xs text-[#0F172A]"
                      />
                    </div>
                  </div>

                  {/* Optional Subtext (EN/BN) */}
                  <div className="space-y-2">
                    <div>
                      <label className="block text-[11px] font-bold text-[#1E293B] mb-1">
                        {t('Short Subtext (EN)', 'সংক্ষিপ্ত বর্ণনা (ইংরেজি)')}
                      </label>
                      <input
                        type="text"
                        value={slide.subtitleEn}
                        onChange={(e) => updateSlide(slide.id, { subtitleEn: e.target.value })}
                        className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#C5CBD4] bg-[#FCFBF8] text-xs text-[#0F172A]"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-[#1E293B] mb-1">
                        {t('Short Subtext (BN)', 'সংক্ষিপ্ত বর্ণনা (বাংলা)')}
                      </label>
                      <input
                        type="text"
                        value={slide.subtitleBn}
                        onChange={(e) => updateSlide(slide.id, { subtitleBn: e.target.value })}
                        className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#C5CBD4] bg-[#FCFBF8] text-xs text-[#0F172A]"
                      />
                    </div>
                  </div>

                  {/* CTA Label (EN/BN) */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[11px] font-bold text-[#1E293B] mb-1">
                        {t('Button Label (EN)', 'বাটনের লেখা (ইংরেজি)')}
                      </label>
                      <input
                        type="text"
                        value={slide.ctaLabelEn}
                        onChange={(e) => updateSlide(slide.id, { ctaLabelEn: e.target.value })}
                        className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#C5CBD4] bg-[#FCFBF8] text-xs text-[#0F172A]"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-[#1E293B] mb-1">
                        {t('Button Label (BN)', 'বাটনের লেখা (বাংলা)')}
                      </label>
                      <input
                        type="text"
                        value={slide.ctaLabelBn}
                        onChange={(e) => updateSlide(slide.id, { ctaLabelBn: e.target.value })}
                        className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#C5CBD4] bg-[#FCFBF8] text-xs text-[#0F172A]"
                      />
                    </div>
                  </div>

                  {/* Destination Target & Quick Filter Links */}
                  <div className="space-y-2 pt-2 border-t border-[#DCE0E6]">
                    <div>
                      <label className="block text-[11px] font-bold text-[#1E293B] mb-1">
                        {t('Click Destination', 'ক্লিক করলে কোথায় যাবে')}
                      </label>
                      <select
                        value={slide.targetType}
                        onChange={(e) =>
                          updateSlide(slide.id, {
                            targetType: e.target.value as NavTargetType,
                          })
                        }
                        className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#C5CBD4] bg-[#FCFBF8] text-xs font-semibold text-[#0F172A]"
                      >
                        {TARGET_OPTIONS.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {t(opt.labelEn, opt.labelBn)}
                          </option>
                        ))}
                      </select>
                    </div>

                    {slide.targetType === 'custom_url' && (
                      <div className="space-y-2">
                        <label className="block text-[11px] font-bold text-[#1E293B]">
                          {t('Custom Path or Filtered Link', 'কাস্টম লিংক বা ফিল্টার পাথ')}
                        </label>
                        <input
                          type="text"
                          value={slide.customUrl || ''}
                          onChange={(e) =>
                            updateSlide(slide.id, { customUrl: e.target.value })
                          }
                          placeholder="/ready-made?on_sale=true"
                          className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#C5CBD4] bg-[#FCFBF8] text-xs font-mono text-[#0F172A]"
                        />
                        <div className="flex flex-wrap gap-1.5">
                          {QUICK_DESTINATION_PRESETS.map((qp) => (
                            <button
                              key={qp.id}
                              type="button"
                              onClick={() =>
                                updateSlide(slide.id, {
                                  targetType: qp.targetType,
                                  customUrl: qp.customUrl,
                                })
                              }
                              className="min-h-[36px] px-2.5 py-1 rounded-lg bg-[#FCFBF8] border border-[#DCE0E6] hover:bg-[#EFECE6] text-[11px] font-semibold text-[#1E293B] cursor-pointer"
                            >
                              {t(qp.labelEn, qp.labelBn)}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Per-Slide Colors (Advanced Mode) */}
                  {editMode === 'advanced' ? (
                    <div className="pt-2.5 border-t border-[#DCE0E6] grid grid-cols-2 gap-2.5">
                      <ColorPickerField
                        label={t('Gradient Start', 'গ্রেডিয়েন্ট শুরু')}
                        value={slide.bgFrom}
                        onChange={(val) => updateSlide(slide.id, { bgFrom: val })}
                      />
                      <ColorPickerField
                        label={t('Gradient End', 'গ্রেডিয়েন্ট শেষ')}
                        value={slide.bgTo}
                        onChange={(val) => updateSlide(slide.id, { bgTo: val })}
                      />
                      <ColorPickerField
                        label={t('Text Color', 'লেখার রঙ')}
                        value={slide.textColor}
                        onChange={(val) =>
                          updateSlide(slide.id, {
                            textColor: val,
                            badgeTextColor: val,
                          })
                        }
                      />
                      <ColorPickerField
                        label={t('Button Fill', 'বাটনের রঙ')}
                        value={slide.ctaBgColor}
                        onChange={(val) => updateSlide(slide.id, { ctaBgColor: val })}
                      />
                      <ColorPickerField
                        label={t('Button Text', 'বাটন লেখার রঙ')}
                        value={slide.ctaTextColor}
                        onChange={(val) => updateSlide(slide.id, { ctaTextColor: val })}
                      />
                    </div>
                  ) : (
                    <QuickModeAppearanceHint onOpenAdvanced={onOpenAdvanced} />
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};
