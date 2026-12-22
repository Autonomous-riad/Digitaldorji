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
import { ColorPickerField } from './BuilderControls';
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
  Trash2,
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
  label: string;
  targetType: NavTargetType;
  customUrl?: string;
}[] = [
  {
    id: 'on_sale',
    label: 'Ready-Made: On Sale Offers',
    targetType: 'custom_url',
    customUrl: '/ready-made?on_sale=true',
  },
  {
    id: 'newest',
    label: 'Ready-Made: New Arrivals',
    targetType: 'custom_url',
    customUrl: '/ready-made?sort=newest',
  },
  {
    id: 'clearance',
    label: 'Ready-Made: Clearance (Lowest Price)',
    targetType: 'custom_url',
    customUrl: '/ready-made?on_sale=true&sort=price_asc',
  },
  {
    id: 'acc_sale',
    label: 'Accessories: On Sale',
    targetType: 'custom_url',
    customUrl: '/accessories?on_sale=true',
  },
  {
    id: 'acc_new',
    label: 'Accessories: New Arrivals',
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
      subtitleEn: 'Fresh fabrics, ready-made wear, and accessories.',
      subtitleBn: 'নতুন কাপড়, রেডিমেড পোশাক ও অ্যাক্সেসরিজ দেখুন।',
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
}> = ({ config, updateConfig }) => {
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
        <h3 className="text-sm font-extrabold text-slate-950 flex items-center gap-1.5">
          <Megaphone className="w-4 h-4 text-slate-800" />
          <span>{t('Promotional Banner Slider', 'প্রমোশনাল ব্যানার স্লাইডার')}</span>
        </h3>
        <p className="text-xs text-slate-600 mt-0.5">
          {t(
            'Auto-sliding homepage banner bar for Offers, New Items, and Clearance Sales.',
            'অফার, নতুন আইটেম ও ক্লিয়ারেন্স সেলের জন্য অটো-স্লাইডিং হোমপেজ ব্যানার বার।'
          )}
        </p>
      </div>

      {/* Global Slider Controls */}
      <div className="bg-white rounded-xl border border-slate-200 p-3.5 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div>
            <p className="text-xs font-bold text-slate-900">
              {t('Show Banner Bar on Homepage', 'হোমপেজে ব্যানার বার দেখান')}
            </p>
            <p className="text-[11px] text-slate-500">
              {t('Toggle the entire promotional slider on or off', 'পুরো প্রমোশনাল স্লাইডার চালু বা বন্ধ করুন')}
            </p>
          </div>
          <button
            type="button"
            onClick={() => updateSlider({ enabled: !slider.enabled })}
            className={`min-h-[34px] px-3 py-1 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
              slider.enabled
                ? 'bg-emerald-700 text-white'
                : 'bg-slate-200 text-slate-700'
            }`}
          >
            {slider.enabled ? t('Active', 'চালু') : t('Hidden', 'বন্ধ')}
          </button>
        </div>

        <div className="pt-2.5 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <label className="flex items-center justify-between gap-2 bg-slate-50 px-3 py-2 rounded-lg border border-slate-200 cursor-pointer">
            <span className="text-xs font-semibold text-slate-800">
              {t('Auto-Slide', 'অটো-স্লাইড')}
            </span>
            <input
              type="checkbox"
              checked={slider.autoPlay}
              onChange={(e) => updateSlider({ autoPlay: e.target.checked })}
              className="w-4 h-4 accent-slate-900 cursor-pointer"
            />
          </label>

          <label className="flex items-center justify-between gap-2 bg-slate-50 px-3 py-2 rounded-lg border border-slate-200 cursor-pointer">
            <span className="text-xs font-semibold text-slate-800">
              {t('Show Arrows', 'তীর চিহ্ন দেখান')}
            </span>
            <input
              type="checkbox"
              checked={slider.showArrows}
              onChange={(e) => updateSlider({ showArrows: e.target.checked })}
              className="w-4 h-4 accent-slate-900 cursor-pointer"
            />
          </label>

          <label className="flex items-center justify-between gap-2 bg-slate-50 px-3 py-2 rounded-lg border border-slate-200 cursor-pointer sm:col-span-2">
            <span className="text-xs font-semibold text-slate-800">
              {t('Show Slide Indicator Dots', 'স্লাইড ডট ইন্ডিকেটর দেখান')}
            </span>
            <input
              type="checkbox"
              checked={slider.showDots}
              onChange={(e) => updateSlider({ showDots: e.target.checked })}
              className="w-4 h-4 accent-slate-900 cursor-pointer"
            />
          </label>
        </div>

        {/* Slide Speed Selector */}
        {slider.autoPlay && (
          <div className="pt-2.5 border-t border-slate-100 space-y-1.5">
            <p className="text-xs font-bold text-slate-800">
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
                    className={`min-h-[34px] rounded-lg text-xs font-bold border transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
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
      <div className="bg-white rounded-xl border border-slate-200 p-3.5 space-y-2.5">
        <p className="text-xs font-bold text-slate-900">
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
                className="min-h-[38px] px-2.5 py-2 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-bold text-slate-800 flex items-center gap-2 cursor-pointer transition-colors"
              >
                <span
                  className="w-3 h-3 rounded-full shrink-0"
                  style={{ backgroundColor: preset.bgFrom }}
                />
                <Plus className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                <span className="truncate">{t(preset.labelEn, preset.labelBn)}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Slides List */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between">
          <p className="text-xs font-bold text-slate-900">
            {t('Banner Slides', 'ব্যানার স্লাইডসমূহ')} ({slider.slides.length})
          </p>
          <p className="text-[11px] text-slate-500">
            {slider.slides.filter((s) => s.visible).length}{' '}
            {t('visible', 'টি দৃশ্যমান')}
          </p>
        </div>

        {slider.slides.length === 0 && (
          <div className="bg-white rounded-xl border border-dashed border-slate-300 p-4 text-center text-xs text-slate-600">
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
                  ? 'bg-white border-slate-200'
                  : 'bg-slate-100 border-slate-200 opacity-75'
              }`}
            >
              {/* Slide Summary Header */}
              <div className="p-2.5 flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => setExpandedId(isExpanded ? null : slide.id)}
                  className="flex items-center gap-2 min-w-0 flex-1 text-left cursor-pointer"
                >
                  <span
                    className="w-3.5 h-3.5 rounded-full shrink-0 border border-black/15"
                    style={{ background: `linear-gradient(135deg, ${slide.bgFrom}, ${slide.bgTo})` }}
                  />
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-extrabold text-slate-900 truncate">
                      {slide.badgeEn || preset.labelEn}: {slide.titleEn}
                    </p>
                    <p className="text-[11px] text-slate-500 truncate">
                      {slide.titleBn || t('Click to edit details', 'বিস্তারিত এডিট করতে ক্লিক করুন')}
                    </p>
                  </div>
                </button>

                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    disabled={idx === 0}
                    onClick={() =>
                      updateSlider({ slides: reorderList(slider.slides, idx, idx - 1) })
                    }
                    className="p-1.5 rounded-md border border-slate-200 hover:bg-slate-100 disabled:opacity-30 cursor-pointer"
                    title={t('Move Up', 'উপরে নিন')}
                  >
                    <ArrowUp className="w-3 h-3" />
                  </button>
                  <button
                    type="button"
                    disabled={idx === slider.slides.length - 1}
                    onClick={() =>
                      updateSlider({ slides: reorderList(slider.slides, idx, idx + 1) })
                    }
                    className="p-1.5 rounded-md border border-slate-200 hover:bg-slate-100 disabled:opacity-30 cursor-pointer"
                    title={t('Move Down', 'নিচে নিন')}
                  >
                    <ArrowDown className="w-3 h-3" />
                  </button>
                  <button
                    type="button"
                    onClick={() => updateSlide(slide.id, { visible: !slide.visible })}
                    className="p-1.5 rounded-md border border-slate-200 hover:bg-slate-100 cursor-pointer"
                    title={slide.visible ? t('Hide Slide', 'লুকান') : t('Show Slide', 'দেখান')}
                  >
                    {slide.visible ? (
                      <Eye className="w-3 h-3 text-emerald-700" />
                    ) : (
                      <EyeOff className="w-3 h-3 text-slate-400" />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDuplicateSlide(slide)}
                    className="p-1.5 rounded-md border border-slate-200 hover:bg-slate-100 cursor-pointer"
                    title={t('Duplicate Slide', 'কপি করুন')}
                  >
                    <Copy className="w-3 h-3 text-slate-600" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeleteSlide(slide.id)}
                    className="p-1.5 rounded-md border border-rose-200 text-rose-700 hover:bg-rose-50 cursor-pointer"
                    title={t('Delete Slide', 'মুছে ফেলুন')}
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setExpandedId(isExpanded ? null : slide.id)}
                    className="p-1.5 rounded-md border border-slate-200 hover:bg-slate-100 cursor-pointer"
                    aria-label={isExpanded ? 'Collapse slide' : 'Expand slide'}
                  >
                    {isExpanded ? (
                      <ChevronUp className="w-3.5 h-3.5 text-slate-700" />
                    ) : (
                      <ChevronDown className="w-3.5 h-3.5 text-slate-700" />
                    )}
                  </button>
                </div>
              </div>

              {/* Expanded Slide Form */}
              {isExpanded && (
                <div className="p-3.5 pt-2 border-t border-slate-200 bg-slate-50/70 space-y-3">
                  {/* Banner Type Selector */}
                  <div className="space-y-1.5">
                    <label className="block text-[11px] font-bold text-slate-700">
                      {t('Banner Category Preset', 'ব্যানার ক্যাটাগরি প্রিসেট')}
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
                            className={`px-2.5 py-1.5 rounded-lg text-xs font-bold border flex items-center gap-1.5 cursor-pointer transition-colors ${
                              active
                                ? 'bg-slate-900 text-white border-slate-900'
                                : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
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
                      <label className="block text-[11px] font-bold text-slate-700 mb-1">
                        Category Tag (EN)
                      </label>
                      <input
                        type="text"
                        value={slide.badgeEn}
                        onChange={(e) => updateSlide(slide.id, { badgeEn: e.target.value })}
                        className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs text-slate-900"
                        placeholder="Special Offer"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-700 mb-1">
                        Category Tag (BN)
                      </label>
                      <input
                        type="text"
                        value={slide.badgeBn}
                        onChange={(e) => updateSlide(slide.id, { badgeBn: e.target.value })}
                        className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs text-slate-900"
                        placeholder="বিশেষ অফার"
                      />
                    </div>
                  </div>

                  {/* Headline (EN/BN) */}
                  <div className="space-y-2">
                    <div>
                      <label className="block text-[11px] font-bold text-slate-700 mb-1">
                        Headline (EN)
                      </label>
                      <input
                        type="text"
                        value={slide.titleEn}
                        onChange={(e) => updateSlide(slide.id, { titleEn: e.target.value })}
                        className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs text-slate-900"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-700 mb-1">
                        Headline (BN)
                      </label>
                      <input
                        type="text"
                        value={slide.titleBn}
                        onChange={(e) => updateSlide(slide.id, { titleBn: e.target.value })}
                        className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs text-slate-900"
                      />
                    </div>
                  </div>

                  {/* Optional Subtext (EN/BN) */}
                  <div className="space-y-2">
                    <div>
                      <label className="block text-[11px] font-bold text-slate-700 mb-1">
                        Short Subtext (EN · Desktop)
                      </label>
                      <input
                        type="text"
                        value={slide.subtitleEn}
                        onChange={(e) => updateSlide(slide.id, { subtitleEn: e.target.value })}
                        className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs text-slate-900"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-700 mb-1">
                        Short Subtext (BN · Desktop)
                      </label>
                      <input
                        type="text"
                        value={slide.subtitleBn}
                        onChange={(e) => updateSlide(slide.id, { subtitleBn: e.target.value })}
                        className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs text-slate-900"
                      />
                    </div>
                  </div>

                  {/* CTA Label (EN/BN) */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[11px] font-bold text-slate-700 mb-1">
                        Button Label (EN)
                      </label>
                      <input
                        type="text"
                        value={slide.ctaLabelEn}
                        onChange={(e) => updateSlide(slide.id, { ctaLabelEn: e.target.value })}
                        className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs text-slate-900"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-700 mb-1">
                        Button Label (BN)
                      </label>
                      <input
                        type="text"
                        value={slide.ctaLabelBn}
                        onChange={(e) => updateSlide(slide.id, { ctaLabelBn: e.target.value })}
                        className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs text-slate-900"
                      />
                    </div>
                  </div>

                  {/* Destination Target & Quick Filter Links */}
                  <div className="space-y-2 pt-2 border-t border-slate-200">
                    <div>
                      <label className="block text-[11px] font-bold text-slate-700 mb-1">
                        Click Destination
                      </label>
                      <select
                        value={slide.targetType}
                        onChange={(e) =>
                          updateSlide(slide.id, {
                            targetType: e.target.value as NavTargetType,
                          })
                        }
                        className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs text-slate-900"
                      >
                        {TARGET_OPTIONS.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    </div>

                    {slide.targetType === 'custom_url' && (
                      <div className="space-y-1.5">
                        <label className="block text-[11px] font-bold text-slate-700">
                          Custom Path or Filtered Link
                        </label>
                        <input
                          type="text"
                          value={slide.customUrl || ''}
                          onChange={(e) =>
                            updateSlide(slide.id, { customUrl: e.target.value })
                          }
                          placeholder="/ready-made?on_sale=true"
                          className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-mono text-slate-900"
                        />
                        <div className="flex flex-wrap gap-1">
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
                              className="px-2 py-1 rounded-md bg-white border border-slate-200 hover:bg-slate-100 text-[11px] font-semibold text-slate-700 cursor-pointer"
                            >
                              {qp.label}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Per-Slide Colors */}
                  <div className="pt-2 border-t border-slate-200 grid grid-cols-2 gap-2.5">
                    <ColorPickerField
                      label="Gradient Start"
                      value={slide.bgFrom}
                      onChange={(val) => updateSlide(slide.id, { bgFrom: val })}
                    />
                    <ColorPickerField
                      label="Gradient End"
                      value={slide.bgTo}
                      onChange={(val) => updateSlide(slide.id, { bgTo: val })}
                    />
                    <ColorPickerField
                      label="Text Color"
                      value={slide.textColor}
                      onChange={(val) =>
                        updateSlide(slide.id, {
                          textColor: val,
                          badgeTextColor: val,
                        })
                      }
                    />
                    <ColorPickerField
                      label="Button Bg"
                      value={slide.ctaBgColor}
                      onChange={(val) => updateSlide(slide.id, { ctaBgColor: val })}
                    />
                    <ColorPickerField
                      label="Button Text"
                      value={slide.ctaTextColor}
                      onChange={(val) => updateSlide(slide.id, { ctaTextColor: val })}
                    />
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};
