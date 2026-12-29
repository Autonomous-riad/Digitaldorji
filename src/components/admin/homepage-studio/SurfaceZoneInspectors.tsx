import React from 'react';
import {
  createSurfaceBackground,
  CustomIconName,
  HomepageCustomizationConfig,
  NavTargetType,
} from '../../../data/defaultHomepageConfig';
import { useTailor } from '../../../context/TailorContext';
import { resolveShopContact } from '../../../config/contactInfo';
import {
  ColorPickerField,
  ConfirmDeleteButton,
  ImageUploadControl,
  QuickModeAppearanceHint,
  StudioEditMode,
  SurfaceBackgroundEditor,
  SyncedSettingsNotice,
} from './BuilderControls';
import { reorderList, TARGET_OPTIONS } from './SectionsAndThemeInspectors';
import {
  ArrowDown,
  ArrowUp,
  Eye,
  EyeOff,
  Footprints,
  Layers,
  MapPin,
  Navigation,
  Plus,
  Sparkles,
  Store,
} from 'lucide-react';

export type AdminSetupNavigateTarget = 'operations' | 'brand_policies';

const ICON_OPTIONS: { value: CustomIconName; labelEn: string; labelBn: string }[] = [
  { value: 'home', labelEn: 'Home', labelBn: 'হোম' },
  { value: 'scissors', labelEn: 'Scissors', labelBn: 'কাঁচি (সেলাই)' },
  { value: 'layers', labelEn: 'Layers', labelBn: 'কাপড়ের স্তর' },
  { value: 'shirt', labelEn: 'Shirt', labelBn: 'পোশাক' },
  { value: 'briefcase', labelEn: 'Briefcase', labelBn: 'অন্যান্য' },
  { value: 'package', labelEn: 'Package', labelBn: 'প্যাকেজ / ট্র্যাক' },
  { value: 'user', labelEn: 'User', labelBn: 'ব্যবহারকারী / লগইন' },
  { value: 'sparkles', labelEn: 'Sparkles', labelBn: 'বিশেষ / হাইলাইট' },
  { value: 'phone', labelEn: 'Phone', labelBn: 'ফোন' },
  { value: 'map_pin', labelEn: 'Map Pin', labelBn: 'লোকেশন পিন' },
  { value: 'clock', labelEn: 'Clock', labelBn: 'সময়' },
  { value: 'shield', labelEn: 'Shield', labelBn: 'নিরাপত্তা' },
  { value: 'truck', labelEn: 'Truck', labelBn: 'ডেলিভারি ট্রাক' },
  { value: 'award', labelEn: 'Award', labelBn: 'মান / গ্যারান্টি' },
  { value: 'ruler', labelEn: 'Ruler', labelBn: 'মাপ / স্কেল' },
];

export const HeaderInspector: React.FC<{
  config: HomepageCustomizationConfig;
  updateConfig: (fn: (prev: HomepageCustomizationConfig) => HomepageCustomizationConfig) => void;
  editMode?: StudioEditMode;
  onOpenAdvanced?: () => void;
  shopSettings?: any;
  onNavigateTab?: (tab: AdminSetupNavigateTarget) => void;
}> = ({
  config,
  updateConfig,
  editMode = 'quick',
  onOpenAdvanced,
  shopSettings,
  onNavigateTab,
}) => {
  const { t } = useTailor();
  const h = config.header;
  const updateHeader = (patch: Partial<HomepageCustomizationConfig['header']>) => {
    updateConfig((prev) => ({
      ...prev,
      header: { ...prev.header, ...patch },
    }));
  };

  const syncedLogoUrl = shopSettings?.brandLogoUrl?.trim() || '';

  return (
    <div className="space-y-4">
      <div>
        <h3 className="text-sm font-extrabold text-[#0F172A] flex items-center gap-1.5">
          <Navigation className="w-4 h-4 text-[#1E293B]" />
          <span>{t('Site Header & Navigation Bar', 'ওয়েবসাইটের হেডার ও মেনু বার')}</span>
        </h3>
        <p className="text-xs text-[#475569] mt-0.5">
          {t(
            'Manage brand title, header toggles, and top navigation tabs.',
            'হেডারের নাম, বাটন ও উপরের মেনু ট্যাবগুলো সাজিয়ে নিন।'
          )}
        </p>
      </div>

      {/* Auto-Synced Brand Logo Notice */}
      <SyncedSettingsNotice
        title={t('Header Logo Auto-Synced from Brand & Policies', 'লোগো "ব্র্যান্ড ও নীতিমালা" থেকে অটো-সিঙ্ককৃত')}
        description={
          syncedLogoUrl
            ? t(
                'Your uploaded brand logo automatically appears across the header, footer, and invoices.',
                'আপনার আপলোড করা ব্র্যান্ড লোগো স্বয়ংক্রিয়ভাবে হেডার, ফুটার ও ইনভয়েসে দেখাবে।'
              )
            : t(
                'No custom logo uploaded yet (showing default scissors icon). Upload your shop logo in Brand & Policies.',
                'এখনো কাস্টম লোগো দেওয়া হয়নি (ডিফল্ট আইকন দেখাচ্ছে)। ব্র্যান্ড ও নীতিমালা থেকে লোগো আপলোড করুন।'
              )
        }
        previewImageUrl={syncedLogoUrl || undefined}
        actionLabel={t('Change Logo in Brand & Policies', 'ব্র্যান্ড ও নীতিমালায় লোগো বদলান')}
        onAction={onNavigateTab ? () => onNavigateTab('brand_policies') : undefined}
      />

      {editMode === 'advanced' && (
        <SurfaceBackgroundEditor
          title={t('Header Background & Text Colors', 'হেডারের ব্যাকগ্রাউন্ড ও লেখার রঙ')}
          surface={h.surfaceBackground}
          onChange={(nextSurface) =>
            updateHeader({
              surfaceBackground: nextSurface,
              bgColor: nextSurface.solidColor,
            })
          }
          textColor={h.textColor}
          mutedTextColor={h.mutedTextColor || h.textColor}
          borderColor={h.borderColor}
          onColorsChange={(colors) =>
            updateHeader({
              ...(colors.textColor ? { textColor: colors.textColor } : {}),
              ...(colors.mutedTextColor ? { mutedTextColor: colors.mutedTextColor } : {}),
              ...(colors.borderColor ? { borderColor: colors.borderColor } : {}),
            })
          }
        />
      )}

      <div className="rounded-xl border border-[#DCE0E6] bg-[#FCFBF8] p-3.5 space-y-3">
        <span className="block text-xs font-extrabold text-[#0F172A]">
          {t('Brand Title & Header Options', 'ব্র্যান্ডের নাম ও হেডার অপশন')}
        </span>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <div className={editMode === 'quick' ? 'sm:col-span-2' : ''}>
            <label className="block text-[11px] font-bold text-[#1E293B] mb-1">
              {t('Header Brand Wordmark', 'হেডারে দোকানের নাম')}
            </label>
            <input
              type="text"
              value={h.logoTitle}
              onChange={(e) => updateHeader({ logoTitle: e.target.value })}
              className="w-full min-h-[42px] px-3 py-2 bg-[#F6F4EF] border border-[#C5CBD4] rounded-xl text-xs font-semibold text-[#0F172A]"
            />
          </div>

          {editMode === 'advanced' && (
            <>
              <div>
                <label className="block text-[11px] font-bold text-[#1E293B] mb-1">
                  {t('Header Height', 'হেডারের উচ্চতা')}
                </label>
                <select
                  value={h.heightPreset || 'standard'}
                  onChange={(e) =>
                    updateHeader({
                      heightPreset: e.target.value as 'compact' | 'standard' | 'tall',
                    })
                  }
                  className="w-full min-h-[42px] px-2.5 py-2 bg-[#F6F4EF] border border-[#C5CBD4] rounded-xl text-xs"
                >
                  <option value="compact">{t('Compact', 'কমপ্যাক্ট')}</option>
                  <option value="standard">{t('Standard', 'স্ট্যান্ডার্ড')}</option>
                  <option value="tall">{t('Tall', 'বড়')}</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-bold text-[#1E293B] mb-1">
                  {t('Nav Link Style', 'মেনু লিংকের স্টাইল')}
                </label>
                <select
                  value={h.linkStyle || 'pill_bar'}
                  onChange={(e) =>
                    updateHeader({
                      linkStyle: e.target.value as 'pill_bar' | 'clean_text' | 'underline',
                    })
                  }
                  className="w-full min-h-[42px] px-2.5 py-2 bg-[#F6F4EF] border border-[#C5CBD4] rounded-xl text-xs"
                >
                  <option value="pill_bar">{t('Segmented Pill Bar', 'পিল বার স্টাইল')}</option>
                  <option value="clean_text">{t('Clean Minimal Text', 'সাদামাটা টেক্সট')}</option>
                  <option value="underline">{t('Text + Active Underline', 'আন্ডারলাইন স্টাইল')}</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-bold text-[#1E293B] mb-1">
                  {t('Nav Alignment', 'মেনুর অবস্থান')}
                </label>
                <select
                  value={h.navAlignment}
                  onChange={(e) =>
                    updateHeader({ navAlignment: e.target.value as 'left' | 'center' | 'right' })
                  }
                  className="w-full min-h-[42px] px-2.5 py-2 bg-[#F6F4EF] border border-[#C5CBD4] rounded-xl text-xs"
                >
                  <option value="left">{t('Left', 'বাম')}</option>
                  <option value="center">{t('Center', 'মাঝে')}</option>
                  <option value="right">{t('Right', 'ডান')}</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-bold text-[#1E293B] mb-1">
                  {t('Title Size', 'নামের সাইজ')}
                </label>
                <select
                  value={h.titleSize}
                  onChange={(e) =>
                    updateHeader({ titleSize: e.target.value as 'sm' | 'md' | 'lg' })
                  }
                  className="w-full min-h-[42px] px-2.5 py-2 bg-[#F6F4EF] border border-[#C5CBD4] rounded-xl text-xs"
                >
                  <option value="sm">{t('Small', 'ছোট')}</option>
                  <option value="md">{t('Medium', 'মাঝারি')}</option>
                  <option value="lg">{t('Large', 'বড়')}</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-bold text-[#1E293B] mb-1">
                  {t('Logo Size', 'লোগোর সাইজ')}
                </label>
                <select
                  value={h.logoSize}
                  onChange={(e) => updateHeader({ logoSize: e.target.value as 'sm' | 'md' | 'lg' })}
                  className="w-full min-h-[42px] px-2.5 py-2 bg-[#F6F4EF] border border-[#C5CBD4] rounded-xl text-xs"
                >
                  <option value="sm">{t('Small', 'ছোট')}</option>
                  <option value="md">{t('Medium', 'মাঝারি')}</option>
                  <option value="lg">{t('Large', 'বড়')}</option>
                </select>
              </div>
            </>
          )}
        </div>

        {editMode === 'advanced' && (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1">
            <ColorPickerField
              label={t('Nav Bar Fill', 'মেনু বার রঙ')}
              value={h.navPillBarBgColor}
              onChange={(val) => updateHeader({ navPillBarBgColor: val })}
            />
            <ColorPickerField
              label={t('Active Tab Fill', 'সক্রিয় ট্যাব রঙ')}
              value={h.activeTabBgColor}
              onChange={(val) => updateHeader({ activeTabBgColor: val })}
            />
            <ColorPickerField
              label={t('Active Tab Text', 'সক্রিয় ট্যাব লেখা')}
              value={h.activeTabTextColor}
              onChange={(val) => updateHeader({ activeTabTextColor: val })}
            />
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1">
          <label className="flex items-center gap-2 min-h-[44px] px-3 py-2 rounded-xl bg-[#F6F4EF] border border-[#DCE0E6] text-xs font-semibold text-[#1E293B] cursor-pointer">
            <input
              type="checkbox"
              checked={h.sticky}
              onChange={(e) => updateHeader({ sticky: e.target.checked })}
              className="w-4 h-4 accent-[#1E293B]"
            />
            <span>{t('Sticky Header', 'স্টিকি হেডার')}</span>
          </label>
          <label className="flex items-center gap-2 min-h-[44px] px-3 py-2 rounded-xl bg-[#F6F4EF] border border-[#DCE0E6] text-xs font-semibold text-[#1E293B] cursor-pointer">
            <input
              type="checkbox"
              checked={h.showLanguageButton}
              onChange={(e) => updateHeader({ showLanguageButton: e.target.checked })}
              className="w-4 h-4 accent-[#1E293B]"
            />
            <span>{t('Language Toggle', 'ভাষা বাটন')}</span>
          </label>
          <label className="flex items-center gap-2 min-h-[44px] px-3 py-2 rounded-xl bg-[#F6F4EF] border border-[#DCE0E6] text-xs font-semibold text-[#1E293B] cursor-pointer">
            <input
              type="checkbox"
              checked={h.showCartButton}
              onChange={(e) => updateHeader({ showCartButton: e.target.checked })}
              className="w-4 h-4 accent-[#1E293B]"
            />
            <span>{t('Cart Button', 'কার্ট বাটন')}</span>
          </label>
        </div>
      </div>

      {/* Navigation Tabs */}
      <div className="rounded-xl border border-[#DCE0E6] bg-[#FCFBF8] p-3.5 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-extrabold text-[#0F172A]">
            {t('Navigation Tabs', 'নেভিগেশন মেনু ট্যাব')}
          </span>
          <button
            type="button"
            onClick={() =>
              updateHeader({
                navTabs: [
                  ...h.navTabs,
                  {
                    id: `tab_${Date.now()}`,
                    labelEn: 'New Tab',
                    labelBn: 'নতুন ট্যাব',
                    icon: 'sparkles',
                    targetType: 'tailoring',
                    visible: true,
                  },
                ],
              })
            }
            className="min-h-[40px] px-3 py-1.5 rounded-xl bg-[#EFECE6] hover:bg-[#E2DFD7] text-[#0F172A] border border-[#DCE0E6] text-xs font-bold flex items-center gap-1 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" /> {t('Add Tab', 'ট্যাব যোগ করুন')}
          </button>
        </div>
        <div className="space-y-2.5">
          {h.navTabs.map((tab, idx) => (
            <div
              key={tab.id}
              className="p-3 rounded-xl bg-[#F6F4EF] border border-[#DCE0E6] space-y-2.5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-extrabold text-[#0F172A]">
                  #{idx + 1} · {t(tab.labelEn, tab.labelBn)}
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={idx === 0}
                    onClick={() =>
                      updateHeader({ navTabs: reorderList(h.navTabs, idx, idx - 1) })
                    }
                    className="min-h-[40px] min-w-[40px] rounded-lg border border-[#DCE0E6] bg-[#FCFBF8] disabled:opacity-30 inline-flex items-center justify-center cursor-pointer"
                    title={t('Move Up', 'উপরে নিন')}
                    aria-label={t('Move Up', 'উপরে নিন')}
                  >
                    <ArrowUp className="w-4 h-4 text-[#1E293B]" />
                  </button>
                  <button
                    type="button"
                    disabled={idx === h.navTabs.length - 1}
                    onClick={() =>
                      updateHeader({ navTabs: reorderList(h.navTabs, idx, idx + 1) })
                    }
                    className="min-h-[40px] min-w-[40px] rounded-lg border border-[#DCE0E6] bg-[#FCFBF8] disabled:opacity-30 inline-flex items-center justify-center cursor-pointer"
                    title={t('Move Down', 'নিচে নিন')}
                    aria-label={t('Move Down', 'নিচে নিন')}
                  >
                    <ArrowDown className="w-4 h-4 text-[#1E293B]" />
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      updateHeader({
                        navTabs: h.navTabs.map((x, i) =>
                          i === idx ? { ...x, visible: !x.visible } : x
                        ),
                      })
                    }
                    className="min-h-[40px] min-w-[40px] rounded-lg border border-[#DCE0E6] bg-[#FCFBF8] inline-flex items-center justify-center cursor-pointer"
                    title={tab.visible ? t('Hide Tab', 'লুকান') : t('Show Tab', 'দেখান')}
                    aria-label={tab.visible ? t('Hide Tab', 'লুকান') : t('Show Tab', 'দেখান')}
                  >
                    {tab.visible ? (
                      <Eye className="w-4 h-4 text-emerald-700" />
                    ) : (
                      <EyeOff className="w-4 h-4 text-[#64748B]" />
                    )}
                  </button>
                  <ConfirmDeleteButton
                    compact
                    onConfirm={() =>
                      updateHeader({ navTabs: h.navTabs.filter((_, i) => i !== idx) })
                    }
                    title={t('Delete Tab', 'ট্যাব মুছুন')}
                  />
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <input
                  type="text"
                  value={tab.labelEn}
                  onChange={(e) =>
                    updateHeader({
                      navTabs: h.navTabs.map((x, i) =>
                        i === idx ? { ...x, labelEn: e.target.value } : x
                      ),
                    })
                  }
                  placeholder={t('Label (EN)', 'নাম (ইংরেজি)')}
                  className="min-h-[42px] px-3 py-2 bg-[#FCFBF8] border border-[#C5CBD4] rounded-xl text-xs"
                />
                <input
                  type="text"
                  value={tab.labelBn}
                  onChange={(e) =>
                    updateHeader({
                      navTabs: h.navTabs.map((x, i) =>
                        i === idx ? { ...x, labelBn: e.target.value } : x
                      ),
                    })
                  }
                  placeholder={t('Label (BN)', 'নাম (বাংলা)')}
                  className="min-h-[42px] px-3 py-2 bg-[#FCFBF8] border border-[#C5CBD4] rounded-xl text-xs"
                />
                <select
                  value={tab.icon}
                  onChange={(e) =>
                    updateHeader({
                      navTabs: h.navTabs.map((x, i) =>
                        i === idx ? { ...x, icon: e.target.value as CustomIconName } : x
                      ),
                    })
                  }
                  className="min-h-[42px] px-2.5 py-2 bg-[#FCFBF8] border border-[#C5CBD4] rounded-xl text-xs"
                >
                  {ICON_OPTIONS.map((ic) => (
                    <option key={ic.value} value={ic.value}>
                      {t(ic.labelEn, ic.labelBn)}
                    </option>
                  ))}
                </select>
                <select
                  value={tab.targetType}
                  onChange={(e) =>
                    updateHeader({
                      navTabs: h.navTabs.map((x, i) =>
                        i === idx ? { ...x, targetType: e.target.value as NavTargetType } : x
                      ),
                    })
                  }
                  className="min-h-[42px] px-2.5 py-2 bg-[#FCFBF8] border border-[#C5CBD4] rounded-xl text-xs"
                >
                  {TARGET_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {t(opt.labelEn, opt.labelBn)}
                    </option>
                  ))}
                </select>
              </div>
              {tab.targetType === 'custom_url' && (
                <input
                  type="text"
                  value={tab.customUrl || ''}
                  onChange={(e) =>
                    updateHeader({
                      navTabs: h.navTabs.map((x, i) =>
                        i === idx ? { ...x, customUrl: e.target.value } : x
                      ),
                    })
                  }
                  placeholder="/ready-made?on_sale=true"
                  className="w-full min-h-[42px] px-3 py-2 bg-[#FCFBF8] border border-[#C5CBD4] rounded-xl text-xs font-mono"
                />
              )}
            </div>
          ))}
        </div>
      </div>

      {editMode === 'quick' && <QuickModeAppearanceHint onOpenAdvanced={onOpenAdvanced} />}
    </div>
  );
};

export const HeroInspector: React.FC<{
  config: HomepageCustomizationConfig;
  updateConfig: (fn: (prev: HomepageCustomizationConfig) => HomepageCustomizationConfig) => void;
  editMode?: StudioEditMode;
  onOpenAdvanced?: () => void;
}> = ({ config, updateConfig, editMode = 'quick', onOpenAdvanced }) => {
  const { t } = useTailor();
  const hero = config.hero;
  const updateHero = (patch: Partial<HomepageCustomizationConfig['hero']>) => {
    updateConfig((prev) => ({
      ...prev,
      hero: { ...prev.hero, ...patch },
    }));
  };

  return (
    <div className="space-y-4">
      <div>
        <h3 className="text-sm font-extrabold text-[#0F172A] flex items-center gap-1.5">
          <Sparkles className="w-4 h-4 text-[#1E293B]" />
          <span>{t('Hero Banner Section', 'হিরো ব্যানার সেকশন')}</span>
        </h3>
        <p className="text-xs text-[#475569] mt-0.5">
          {t(
            'Edit your main homepage headline, subtitle, and action buttons.',
            'হোমপেজের প্রধান শিরোনাম, উপ-শিরোনাম ও অ্যাকশন বাটনগুলো এডিট করুন।'
          )}
        </p>
      </div>

      {editMode === 'advanced' && (
        <SurfaceBackgroundEditor
          title={t('Hero Banner Background & Colors', 'হিরো ব্যানারের ব্যাকগ্রাউন্ড ও রঙ')}
          surface={hero.surfaceBackground}
          onChange={(nextSurface) =>
            updateHero({
              surfaceBackground: nextSurface,
              bgType: nextSurface.mode,
              bgSolidColor: nextSurface.solidColor,
              bgGradientFrom: nextSurface.gradientFrom,
              bgGradientVia: nextSurface.gradientVia || '',
              bgGradientTo: nextSurface.gradientTo,
              bgImageUrl: nextSurface.imageUrl,
              bgOverlayOpacity: nextSurface.overlayOpacity,
              overlayColor: nextSurface.overlayColor,
            })
          }
          textColor={hero.textColor}
          mutedTextColor={hero.mutedTextColor || hero.textColor}
          borderColor={hero.borderColor || '#9BA3B0'}
          onColorsChange={(colors) =>
            updateHero({
              ...(colors.textColor ? { textColor: colors.textColor } : {}),
              ...(colors.mutedTextColor ? { mutedTextColor: colors.mutedTextColor } : {}),
              ...(colors.borderColor ? { borderColor: colors.borderColor } : {}),
            })
          }
        />
      )}

      <div className="rounded-xl border border-[#DCE0E6] bg-[#FCFBF8] p-3.5 space-y-3">
        <span className="block text-xs font-extrabold text-[#0F172A]">
          {t('Hero Headline & Subtitle', 'হিরো শিরোনাম ও বর্ণনা')}
        </span>

        {editMode === 'advanced' && (
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-[11px] font-bold text-[#1E293B] mb-1">
                {t('Heading Scale', 'শিরোনামের সাইজ')}
              </label>
              <select
                value={hero.headingSize}
                onChange={(e) =>
                  updateHero({ headingSize: e.target.value as 'sm' | 'md' | 'lg' | 'xl' })
                }
                className="w-full min-h-[42px] px-2.5 py-2 bg-[#F6F4EF] border border-[#C5CBD4] rounded-xl text-xs"
              >
                <option value="sm">{t('Compact', 'ছোট')}</option>
                <option value="md">{t('Medium', 'মাঝারি')}</option>
                <option value="lg">{t('Large', 'বড়')}</option>
                <option value="xl">{t('Extra Large', 'অতিরিক্ত বড়')}</option>
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-bold text-[#1E293B] mb-1">
                {t('Hero Padding', 'ব্যানারের উচ্চতা')}
              </label>
              <select
                value={hero.paddingSize || 'standard'}
                onChange={(e) =>
                  updateHero({
                    paddingSize: e.target.value as 'compact' | 'standard' | 'spacious',
                  })
                }
                className="w-full min-h-[42px] px-2.5 py-2 bg-[#F6F4EF] border border-[#C5CBD4] rounded-xl text-xs"
              >
                <option value="compact">{t('Compact', 'কমপ্যাক্ট')}</option>
                <option value="standard">{t('Standard', 'স্ট্যান্ডার্ড')}</option>
                <option value="spacious">{t('Spacious', 'প্রশস্ত')}</option>
              </select>
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <div>
            <label className="block text-[11px] font-bold text-[#1E293B] mb-1">
              {t('Headline (EN)', 'শিরোনাম (ইংরেজি)')}
            </label>
            <textarea
              rows={2}
              value={hero.headingEn}
              onChange={(e) => updateHero({ headingEn: e.target.value })}
              className="w-full px-3 py-2 bg-[#F6F4EF] border border-[#C5CBD4] rounded-xl text-xs text-[#0F172A]"
            />
          </div>
          <div>
            <label className="block text-[11px] font-bold text-[#1E293B] mb-1">
              {t('Headline (BN)', 'শিরোনাম (বাংলা)')}
            </label>
            <textarea
              rows={2}
              value={hero.headingBn}
              onChange={(e) => updateHero({ headingBn: e.target.value })}
              className="w-full px-3 py-2 bg-[#F6F4EF] border border-[#C5CBD4] rounded-xl text-xs text-[#0F172A]"
            />
          </div>
        </div>

        <label className="flex items-center gap-2 min-h-[44px] px-3 py-2 rounded-xl bg-[#F6F4EF] border border-[#DCE0E6] text-xs font-semibold text-[#1E293B] cursor-pointer">
          <input
            type="checkbox"
            checked={hero.showSubtitle}
            onChange={(e) => updateHero({ showSubtitle: e.target.checked })}
            className="w-4 h-4 accent-[#1E293B]"
          />
          <span>{t('Show Subtitle Text', 'উপ-শিরোনাম দেখান')}</span>
        </label>

        {hero.showSubtitle && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div>
              <label className="block text-[11px] font-bold text-[#1E293B] mb-1">
                {t('Subtitle (EN)', 'উপ-শিরোনাম (ইংরেজি)')}
              </label>
              <textarea
                rows={2}
                value={hero.subtitleEn}
                onChange={(e) => updateHero({ subtitleEn: e.target.value })}
                className="w-full px-3 py-2 bg-[#F6F4EF] border border-[#C5CBD4] rounded-xl text-xs text-[#0F172A]"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-[#1E293B] mb-1">
                {t('Subtitle (BN)', 'উপ-শিরোনাম (বাংলা)')}
              </label>
              <textarea
                rows={2}
                value={hero.subtitleBn}
                onChange={(e) => updateHero({ subtitleBn: e.target.value })}
                className="w-full px-3 py-2 bg-[#F6F4EF] border border-[#C5CBD4] rounded-xl text-xs text-[#0F172A]"
              />
            </div>
          </div>
        )}
      </div>

      {/* Hero Action Buttons (Full Target, Icon, Per-Button Colors & Visibility Support) */}
      <div className="rounded-xl border border-[#DCE0E6] bg-[#FCFBF8] p-3.5 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-extrabold text-[#0F172A]">
            {t('Hero Action Buttons', 'হিরো অ্যাকশন বাটনসমূহ')}
          </span>
          <button
            type="button"
            onClick={() =>
              updateHero({
                buttons: [
                  ...hero.buttons,
                  {
                    id: `hero_btn_${Date.now()}`,
                    labelEn: 'Explore Designs',
                    labelBn: 'ডিজাইন দেখুন',
                    targetType: 'tailoring',
                    bgColor: '#FCFBF8',
                    textColor: '#0F172A',
                    icon: 'sparkles',
                    visible: true,
                  },
                ],
              })
            }
            className="min-h-[40px] px-3 py-1.5 rounded-xl bg-[#EFECE6] hover:bg-[#E2DFD7] text-[#0F172A] border border-[#DCE0E6] text-xs font-bold flex items-center gap-1 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" /> {t('Add Button', 'বাটন যোগ করুন')}
          </button>
        </div>

        {hero.buttons.length === 0 && (
          <p className="text-xs text-[#64748B] text-center py-3 border border-dashed border-[#C5CBD4] rounded-xl">
            {t('No hero buttons configured yet.', 'এখনো কোনো হিরো বাটন নেই।')}
          </p>
        )}

        {hero.buttons.map((btn, idx) => (
          <div
            key={btn.id}
            className={`p-3 rounded-xl border space-y-2.5 ${
              btn.visible
                ? 'bg-[#F6F4EF] border-[#DCE0E6]'
                : 'bg-[#EFECE6] border-[#DCE0E6] opacity-70'
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-extrabold text-[#0F172A]">
                #{idx + 1} · {t(btn.labelEn, btn.labelBn)}
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={idx === 0}
                  onClick={() =>
                    updateHero({ buttons: reorderList(hero.buttons, idx, idx - 1) })
                  }
                  className="min-h-[40px] min-w-[40px] rounded-lg border border-[#DCE0E6] bg-[#FCFBF8] disabled:opacity-30 inline-flex items-center justify-center cursor-pointer"
                  title={t('Move Up', 'উপরে নিন')}
                  aria-label={t('Move Up', 'উপরে নিন')}
                >
                  <ArrowUp className="w-4 h-4 text-[#1E293B]" />
                </button>
                <button
                  type="button"
                  disabled={idx === hero.buttons.length - 1}
                  onClick={() =>
                    updateHero({ buttons: reorderList(hero.buttons, idx, idx + 1) })
                  }
                  className="min-h-[40px] min-w-[40px] rounded-lg border border-[#DCE0E6] bg-[#FCFBF8] disabled:opacity-30 inline-flex items-center justify-center cursor-pointer"
                  title={t('Move Down', 'নিচে নিন')}
                  aria-label={t('Move Down', 'নিচে নিন')}
                >
                  <ArrowDown className="w-4 h-4 text-[#1E293B]" />
                </button>
                <button
                  type="button"
                  onClick={() =>
                    updateHero({
                      buttons: hero.buttons.map((b, i) =>
                        i === idx ? { ...b, visible: !b.visible } : b
                      ),
                    })
                  }
                  className="min-h-[40px] min-w-[40px] rounded-lg border border-[#DCE0E6] bg-[#FCFBF8] inline-flex items-center justify-center cursor-pointer"
                  title={btn.visible ? t('Hide Button', 'লুকান') : t('Show Button', 'দেখান')}
                  aria-label={btn.visible ? t('Hide Button', 'লুকান') : t('Show Button', 'দেখান')}
                >
                  {btn.visible ? (
                    <Eye className="w-4 h-4 text-emerald-700" />
                  ) : (
                    <EyeOff className="w-4 h-4 text-[#64748B]" />
                  )}
                </button>
                <ConfirmDeleteButton
                  compact
                  onConfirm={() =>
                    updateHero({ buttons: hero.buttons.filter((_, i) => i !== idx) })
                  }
                  title={t('Delete Button', 'বাটন মুছুন')}
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <div>
                <label className="block text-[10px] font-bold text-[#475569] mb-1">
                  {t('Button Label (EN)', 'লেখা (ইংরেজি)')}
                </label>
                <input
                  type="text"
                  value={btn.labelEn}
                  onChange={(e) =>
                    updateHero({
                      buttons: hero.buttons.map((b, i) =>
                        i === idx ? { ...b, labelEn: e.target.value } : b
                      ),
                    })
                  }
                  placeholder="Label EN"
                  className="w-full min-h-[42px] px-3 py-2 bg-[#FCFBF8] border border-[#C5CBD4] rounded-xl text-xs"
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold text-[#475569] mb-1">
                  {t('Button Label (BN)', 'লেখা (বাংলা)')}
                </label>
                <input
                  type="text"
                  value={btn.labelBn}
                  onChange={(e) =>
                    updateHero({
                      buttons: hero.buttons.map((b, i) =>
                        i === idx ? { ...b, labelBn: e.target.value } : b
                      ),
                    })
                  }
                  placeholder="লেখা বাংলায়"
                  className="w-full min-h-[42px] px-3 py-2 bg-[#FCFBF8] border border-[#C5CBD4] rounded-xl text-xs"
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold text-[#475569] mb-1">
                  {t('Destination Link', 'গন্তব্য লিংক')}
                </label>
                <select
                  value={btn.targetType}
                  onChange={(e) =>
                    updateHero({
                      buttons: hero.buttons.map((b, i) =>
                        i === idx ? { ...b, targetType: e.target.value as NavTargetType } : b
                      ),
                    })
                  }
                  className="w-full min-h-[42px] px-2.5 py-2 bg-[#FCFBF8] border border-[#C5CBD4] rounded-xl text-xs font-semibold"
                >
                  {TARGET_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {t(opt.labelEn, opt.labelBn)}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[10px] font-bold text-[#475569] mb-1">
                  {t('Button Icon', 'আইকন')}
                </label>
                <select
                  value={btn.icon}
                  onChange={(e) =>
                    updateHero({
                      buttons: hero.buttons.map((b, i) =>
                        i === idx ? { ...b, icon: e.target.value as CustomIconName } : b
                      ),
                    })
                  }
                  className="w-full min-h-[42px] px-2.5 py-2 bg-[#FCFBF8] border border-[#C5CBD4] rounded-xl text-xs"
                >
                  {ICON_OPTIONS.map((ic) => (
                    <option key={ic.value} value={ic.value}>
                      {t(ic.labelEn, ic.labelBn)}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {btn.targetType === 'custom_url' && (
              <div>
                <label className="block text-[10px] font-bold text-[#475569] mb-1">
                  {t('Custom Link Path or URL', 'কাস্টম লিংক')}
                </label>
                <input
                  type="text"
                  value={btn.customUrl || ''}
                  onChange={(e) =>
                    updateHero({
                      buttons: hero.buttons.map((b, i) =>
                        i === idx ? { ...b, customUrl: e.target.value } : b
                      ),
                    })
                  }
                  placeholder="/ready-made?on_sale=true"
                  className="w-full min-h-[42px] px-3 py-2 bg-[#FCFBF8] border border-[#C5CBD4] rounded-xl text-xs font-mono"
                />
              </div>
            )}

            {editMode === 'advanced' && (
              <div className="grid grid-cols-2 gap-2 pt-1">
                <ColorPickerField
                  label={t('Button Fill', 'বাটন রঙ')}
                  value={btn.bgColor}
                  onChange={(val) =>
                    updateHero({
                      buttons: hero.buttons.map((b, i) =>
                        i === idx ? { ...b, bgColor: val } : b
                      ),
                    })
                  }
                />
                <ColorPickerField
                  label={t('Button Text', 'লেখার রঙ')}
                  value={btn.textColor}
                  onChange={(val) =>
                    updateHero({
                      buttons: hero.buttons.map((b, i) =>
                        i === idx ? { ...b, textColor: val } : b
                      ),
                    })
                  }
                />
              </div>
            )}
          </div>
        ))}
      </div>

      {editMode === 'quick' && <QuickModeAppearanceHint onOpenAdvanced={onOpenAdvanced} />}
    </div>
  );
};

export const HeroCardInspector: React.FC<{
  config: HomepageCustomizationConfig;
  updateConfig: (fn: (prev: HomepageCustomizationConfig) => HomepageCustomizationConfig) => void;
  editMode?: StudioEditMode;
  onOpenAdvanced?: () => void;
  shopSettings?: any;
  onNavigateTab?: (tab: AdminSetupNavigateTarget) => void;
}> = ({
  config,
  updateConfig,
  editMode = 'quick',
  onOpenAdvanced,
  shopSettings,
  onNavigateTab,
}) => {
  const { t } = useTailor();
  const sc = config.hero.shopCard;
  const updateShopCard = (patch: Partial<HomepageCustomizationConfig['hero']['shopCard']>) => {
    updateConfig((prev) => ({
      ...prev,
      hero: {
        ...prev.hero,
        shopCard: { ...prev.hero.shopCard, ...patch },
      },
    }));
  };

  const syncedLogoUrl = shopSettings?.brandLogoUrl?.trim() || '';

  return (
    <div className="space-y-4">
      <div className="flex items-start justify-between gap-2">
        <div>
          <h3 className="text-sm font-extrabold text-[#0F172A] flex items-center gap-1.5">
            <Store className="w-4 h-4 text-[#1E293B]" />
            <span>{t('Shop Atelier Info Card', 'দোকানের তথ্য কার্ড')}</span>
          </h3>
          <p className="text-xs text-[#475569] mt-0.5">
            {t(
              'Customize your shop info card title, open status badge, and guarantee text.',
              'দোকানের কার্ডের নাম, খোলা থাকার ব্যাজ ও গ্যারান্টি বার্তা সাজান।'
            )}
          </p>
        </div>
        <label className="flex items-center gap-2 min-h-[40px] px-3 rounded-xl bg-[#FCFBF8] border border-[#DCE0E6] text-xs font-bold text-[#0F172A] cursor-pointer shrink-0">
          <input
            type="checkbox"
            checked={sc.visible}
            onChange={(e) => updateShopCard({ visible: e.target.checked })}
            className="w-4 h-4 accent-[#1E293B]"
          />
          <span>{t('Show', 'দেখান')}</span>
        </label>
      </div>

      <SyncedSettingsNotice
        title={t('Shop Card Logo Synced with Brand Logo', 'কার্ড লোগো ব্র্যান্ড লোগোর সাথে সিঙ্ককৃত')}
        description={t(
          'Your shop logo from Brand & Policies automatically appears on this card.',
          'ব্র্যান্ড ও নীতিমালায় দেওয়া লোগো স্বয়ংক্রিয়ভাবে এই কার্ডে দেখাবে।'
        )}
        previewImageUrl={syncedLogoUrl || undefined}
        actionLabel={t('Open Brand & Policies', 'ব্র্যান্ড ও নীতিমালা খুলুন')}
        onAction={onNavigateTab ? () => onNavigateTab('brand_policies') : undefined}
      />

      {editMode === 'advanced' && (
        <SurfaceBackgroundEditor
          title={t('Shop Card Background & Ink', 'শপ কার্ডের ব্যাকগ্রাউন্ড ও রঙ')}
          surface={sc.surfaceBackground}
          onChange={(nextSurface) =>
            updateShopCard({
              surfaceBackground: nextSurface,
              bgColor: nextSurface.solidColor,
            })
          }
          textColor={sc.textColor}
          mutedTextColor={sc.mutedTextColor || sc.textColor}
          borderColor={sc.borderColor || '#C5CBD4'}
          onColorsChange={(colors) =>
            updateShopCard({
              ...(colors.textColor ? { textColor: colors.textColor } : {}),
              ...(colors.mutedTextColor ? { mutedTextColor: colors.mutedTextColor } : {}),
              ...(colors.borderColor ? { borderColor: colors.borderColor } : {}),
            })
          }
        />
      )}

      <div className="rounded-xl border border-[#DCE0E6] bg-[#FCFBF8] p-3.5 space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <div className={editMode === 'quick' ? 'sm:col-span-2' : ''}>
            <label className="block text-[11px] font-bold text-[#1E293B] mb-1">
              {t('Card Title Override (Optional)', 'কার্ডের কাস্টম শিরোনাম (ঐচ্ছিক)')}
            </label>
            <input
              type="text"
              value={sc.customTitle}
              onChange={(e) => updateShopCard({ customTitle: e.target.value })}
              placeholder={shopSettings?.shopName || 'Digital Dorji Atelier'}
              className="w-full min-h-[42px] px-3 py-2 bg-[#F6F4EF] border border-[#C5CBD4] rounded-xl text-xs"
            />
          </div>
          {editMode === 'advanced' && (
            <ColorPickerField
              label={t('Icon Box Color', 'আইকন বক্সের রঙ')}
              value={sc.iconBgColor}
              onChange={(val) => updateShopCard({ iconBgColor: val })}
            />
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
          <label className="flex items-center gap-2 min-h-[42px] px-3 py-1.5 rounded-xl bg-[#F6F4EF] border border-[#DCE0E6] text-xs font-semibold text-[#1E293B] cursor-pointer">
            <input
              type="checkbox"
              checked={sc.showStatusBadge}
              onChange={(e) => updateShopCard({ showStatusBadge: e.target.checked })}
              className="w-4 h-4 accent-[#1E293B]"
            />
            <span>{t('Show Open Status Badge', 'খোলা থাকার ব্যাজ দেখান')}</span>
          </label>
          <label className="flex items-center gap-2 min-h-[42px] px-3 py-1.5 rounded-xl bg-[#F6F4EF] border border-[#DCE0E6] text-xs font-semibold text-[#1E293B] cursor-pointer">
            <input
              type="checkbox"
              checked={sc.showGuaranteeBar}
              onChange={(e) => updateShopCard({ showGuaranteeBar: e.target.checked })}
              className="w-4 h-4 accent-[#1E293B]"
            />
            <span>{t('Show Guarantee Bar', 'গ্যারান্টি বার দেখান')}</span>
          </label>
        </div>

        {sc.showStatusBadge && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <div>
              <label className="block text-[11px] font-bold text-[#1E293B] mb-1">
                {t('Status Badge (EN)', 'স্ট্যাটাস ব্যাজ (ইংরেজি)')}
              </label>
              <input
                type="text"
                value={sc.statusBadgeEn}
                onChange={(e) => updateShopCard({ statusBadgeEn: e.target.value })}
                placeholder="Open Today"
                className="w-full min-h-[42px] px-3 py-2 bg-[#F6F4EF] border border-[#C5CBD4] rounded-xl text-xs"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-[#1E293B] mb-1">
                {t('Status Badge (BN)', 'স্ট্যাটাস ব্যাজ (বাংলা)')}
              </label>
              <input
                type="text"
                value={sc.statusBadgeBn}
                onChange={(e) => updateShopCard({ statusBadgeBn: e.target.value })}
                placeholder="খোলা আছে"
                className="w-full min-h-[42px] px-3 py-2 bg-[#F6F4EF] border border-[#C5CBD4] rounded-xl text-xs"
              />
            </div>
          </div>
        )}

        {sc.showGuaranteeBar && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <div>
              <label className="block text-[11px] font-bold text-[#1E293B] mb-1">
                {t('Guarantee Text (EN)', 'গ্যারান্টি বার্তা (ইংরেজি)')}
              </label>
              <input
                type="text"
                value={sc.guaranteeTextEn}
                onChange={(e) => updateShopCard({ guaranteeTextEn: e.target.value })}
                placeholder="7-Day Free Alteration Guarantee"
                className="w-full min-h-[42px] px-3 py-2 bg-[#F6F4EF] border border-[#C5CBD4] rounded-xl text-xs"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-[#1E293B] mb-1">
                {t('Guarantee Text (BN)', 'গ্যারান্টি বার্তা (বাংলা)')}
              </label>
              <input
                type="text"
                value={sc.guaranteeTextBn}
                onChange={(e) => updateShopCard({ guaranteeTextBn: e.target.value })}
                placeholder="৭ দিনের ফ্রি ফিটিং ও অল্টারেশন গ্যারান্টি"
                className="w-full min-h-[42px] px-3 py-2 bg-[#F6F4EF] border border-[#C5CBD4] rounded-xl text-xs"
              />
            </div>
          </div>
        )}
      </div>

      {editMode === 'quick' && <QuickModeAppearanceHint onOpenAdvanced={onOpenAdvanced} />}
    </div>
  );
};

export const DivisionsInspector: React.FC<{
  config: HomepageCustomizationConfig;
  updateConfig: (fn: (prev: HomepageCustomizationConfig) => HomepageCustomizationConfig) => void;
  editMode?: StudioEditMode;
  onOpenAdvanced?: () => void;
}> = ({ config, updateConfig, editMode = 'quick', onOpenAdvanced }) => {
  const { t } = useTailor();
  const div = config.divisions;
  const updateDiv = (patch: Partial<HomepageCustomizationConfig['divisions']>) => {
    updateConfig((prev) => ({
      ...prev,
      divisions: { ...prev.divisions, ...patch },
    }));
  };

  return (
    <div className="space-y-4">
      <div>
        <h3 className="text-sm font-extrabold text-[#0F172A] flex items-center gap-1.5">
          <Layers className="w-4 h-4 text-[#1E293B]" />
          <span>{t('Service & Product Divisions', 'সেবা ও পণ্য বিভাগসমূহ')}</span>
        </h3>
        <p className="text-xs text-[#475569] mt-0.5">
          {t(
            'Edit your main Tailoring, Fabrics, and Ready-Made cards.',
            'সেলাই, থান কাপড় ও রেডিমেড পোশাকের কার্ডগুলোর লেখা, ছবি ও বাটন এডিট করুন।'
          )}
        </p>
      </div>

      {editMode === 'advanced' && (
        <SurfaceBackgroundEditor
          title={t('Divisions Container Background', 'বিভাগ সেকশনের ব্যাকগ্রাউন্ড')}
          surface={div.surfaceBackground}
          onChange={(nextSurface) => updateDiv({ surfaceBackground: nextSurface })}
          textColor={div.textColor || config.pageTheme.primaryTextColor}
          mutedTextColor={div.mutedTextColor || config.pageTheme.mutedTextColor || '#334155'}
          borderColor={div.borderColor || '#DCE0E6'}
          onColorsChange={(colors) =>
            updateDiv({
              ...(colors.textColor ? { textColor: colors.textColor } : {}),
              ...(colors.mutedTextColor ? { mutedTextColor: colors.mutedTextColor } : {}),
              ...(colors.borderColor ? { borderColor: colors.borderColor } : {}),
            })
          }
        />
      )}

      <div className="rounded-xl border border-[#DCE0E6] bg-[#FCFBF8] p-3.5 space-y-2.5">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <div>
            <label className="block text-[11px] font-bold text-[#1E293B] mb-1">
              {t('Section Title (EN)', 'সেকশন শিরোনাম (ইংরেজি)')}
            </label>
            <input
              type="text"
              value={div.titleEn}
              onChange={(e) => updateDiv({ titleEn: e.target.value })}
              className="w-full min-h-[42px] px-3 py-2 bg-[#F6F4EF] border border-[#C5CBD4] rounded-xl text-xs"
            />
          </div>
          <div>
            <label className="block text-[11px] font-bold text-[#1E293B] mb-1">
              {t('Section Title (BN)', 'সেকশন শিরোনাম (বাংলা)')}
            </label>
            <input
              type="text"
              value={div.titleBn}
              onChange={(e) => updateDiv({ titleBn: e.target.value })}
              className="w-full min-h-[42px] px-3 py-2 bg-[#F6F4EF] border border-[#C5CBD4] rounded-xl text-xs"
            />
          </div>
          {editMode === 'advanced' && (
            <div>
              <label className="block text-[11px] font-bold text-[#1E293B] mb-1">
                {t('Desktop Columns', 'কলাম সংখ্যা')}
              </label>
              <select
                value={div.columns}
                onChange={(e) => updateDiv({ columns: Number(e.target.value) as 1 | 2 | 3 })}
                className="w-full min-h-[42px] px-2.5 py-2 bg-[#F6F4EF] border border-[#C5CBD4] rounded-xl text-xs"
              >
                <option value={1}>{t('1 Column', '১ কলাম')}</option>
                <option value={2}>{t('2 Columns', '২ কলাম')}</option>
                <option value={3}>{t('3 Columns', '৩ কলাম')}</option>
              </select>
            </div>
          )}
        </div>
      </div>

      {div.cards.map((card, idx) => (
        <div
          key={card.id}
          className={`rounded-xl border p-3.5 space-y-3 ${
            card.visible
              ? 'bg-[#FCFBF8] border-[#DCE0E6]'
              : 'bg-[#EFECE6] border-[#DCE0E6] opacity-70'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-extrabold text-[#0F172A] truncate">
              #{idx + 1} · {t(card.titleEn, card.titleBn)}
            </span>
            <button
              type="button"
              onClick={() =>
                updateDiv({
                  cards: div.cards.map((c, i) =>
                    i === idx ? { ...c, visible: !c.visible } : c
                  ),
                })
              }
              className="min-h-[40px] px-3 rounded-lg border border-[#DCE0E6] bg-[#F6F4EF] inline-flex items-center gap-1.5 text-[11px] font-bold text-[#1E293B] cursor-pointer shrink-0"
            >
              {card.visible ? (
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
          </div>

          {editMode === 'advanced' && (
            <SurfaceBackgroundEditor
              title={t('Card Background & Ink', 'কার্ডের ব্যাকগ্রাউন্ড ও রঙ')}
              surface={
                card.surfaceBackground ||
                createSurfaceBackground({ mode: 'solid', solidColor: card.cardBgColor })
              }
              onChange={(nextSurface) =>
                updateDiv({
                  cards: div.cards.map((c, i) =>
                    i === idx
                      ? { ...c, surfaceBackground: nextSurface, cardBgColor: nextSurface.solidColor }
                      : c
                  ),
                })
              }
              textColor={card.textColor || '#0F172A'}
              mutedTextColor={card.mutedTextColor || '#334155'}
              borderColor={card.borderColor || '#C5CBD4'}
              onColorsChange={(colors) =>
                updateDiv({
                  cards: div.cards.map((c, i) => (i === idx ? { ...c, ...colors } : c)),
                })
              }
              showBlurOption={false}
            />
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <div>
              <label className="block text-[10px] font-bold text-[#475569] mb-1">
                {t('Card Title (EN)', 'শিরোনাম (ইংরেজি)')}
              </label>
              <input
                type="text"
                value={card.titleEn}
                onChange={(e) =>
                  updateDiv({
                    cards: div.cards.map((c, i) =>
                      i === idx ? { ...c, titleEn: e.target.value } : c
                    ),
                  })
                }
                className="w-full min-h-[42px] px-3 py-2 bg-[#F6F4EF] border border-[#C5CBD4] rounded-xl text-xs font-bold"
              />
            </div>
            <div>
              <label className="block text-[10px] font-bold text-[#475569] mb-1">
                {t('Card Title (BN)', 'শিরোনাম (বাংলা)')}
              </label>
              <input
                type="text"
                value={card.titleBn}
                onChange={(e) =>
                  updateDiv({
                    cards: div.cards.map((c, i) =>
                      i === idx ? { ...c, titleBn: e.target.value } : c
                    ),
                  })
                }
                className="w-full min-h-[42px] px-3 py-2 bg-[#F6F4EF] border border-[#C5CBD4] rounded-xl text-xs"
              />
            </div>
            <div>
              <label className="block text-[10px] font-bold text-[#475569] mb-1">
                {t('Button Label (EN)', 'বাটন লেখা (ইংরেজি)')}
              </label>
              <input
                type="text"
                value={card.buttonLabelEn}
                onChange={(e) =>
                  updateDiv({
                    cards: div.cards.map((c, i) =>
                      i === idx ? { ...c, buttonLabelEn: e.target.value } : c
                    ),
                  })
                }
                className="w-full min-h-[42px] px-3 py-2 bg-[#F6F4EF] border border-[#C5CBD4] rounded-xl text-xs"
              />
            </div>
            <div>
              <label className="block text-[10px] font-bold text-[#475569] mb-1">
                {t('Button Label (BN)', 'বাটন লেখা (বাংলা)')}
              </label>
              <input
                type="text"
                value={card.buttonLabelBn}
                onChange={(e) =>
                  updateDiv({
                    cards: div.cards.map((c, i) =>
                      i === idx ? { ...c, buttonLabelBn: e.target.value } : c
                    ),
                  })
                }
                className="w-full min-h-[42px] px-3 py-2 bg-[#F6F4EF] border border-[#C5CBD4] rounded-xl text-xs"
              />
            </div>
          </div>

          <ImageUploadControl
            label={t('Card Photo (Optional)', 'কার্ডের ছবি (ঐচ্ছিক)')}
            imageUrl={card.imageUrl}
            onChange={(url) =>
              updateDiv({
                cards: div.cards.map((c, i) =>
                  i === idx ? { ...c, imageUrl: url } : c
                ),
              })
            }
          />
        </div>
      ))}

      {editMode === 'quick' && <QuickModeAppearanceHint onOpenAdvanced={onOpenAdvanced} />}
    </div>
  );
};

export const CoverageCardInspector: React.FC<{
  config: HomepageCustomizationConfig;
  updateConfig: (fn: (prev: HomepageCustomizationConfig) => HomepageCustomizationConfig) => void;
  editMode?: StudioEditMode;
  onOpenAdvanced?: () => void;
}> = ({ config, updateConfig, editMode = 'quick', onOpenAdvanced }) => {
  const { t } = useTailor();
  const pc = config.processCoverage;
  const updatePc = (patch: Partial<HomepageCustomizationConfig['processCoverage']>) => {
    updateConfig((prev) => ({
      ...prev,
      processCoverage: { ...prev.processCoverage, ...patch },
    }));
  };

  return (
    <div className="space-y-4">
      <div className="flex items-start justify-between gap-2">
        <div>
          <h3 className="text-sm font-extrabold text-[#0F172A] flex items-center gap-1.5">
            <MapPin className="w-4 h-4 text-[#1E293B]" />
            <span>{t('Delivery Coverage Area', 'ডেলিভারি এলাকা ও জোন')}</span>
          </h3>
          <p className="text-xs text-[#475569] mt-0.5">
            {t(
              'Customize your pickup & nationwide courier delivery information cards.',
              'পিকআপ ও সারাদেশে কুরিয়ার ডেলিভারির তথ্য কার্ডগুলো সাজিয়ে নিন।'
            )}
          </p>
        </div>
        <label className="flex items-center gap-2 min-h-[40px] px-3 rounded-xl bg-[#FCFBF8] border border-[#DCE0E6] text-xs font-bold text-[#0F172A] cursor-pointer shrink-0">
          <input
            type="checkbox"
            checked={pc.showCoverageCard}
            onChange={(e) => updatePc({ showCoverageCard: e.target.checked })}
            className="w-4 h-4 accent-[#1E293B]"
          />
          <span>{t('Show', 'দেখান')}</span>
        </label>
      </div>

      {editMode === 'advanced' && (
        <SurfaceBackgroundEditor
          title={t('Coverage Card Background & Ink', 'কভারেজ কার্ডের ব্যাকগ্রাউন্ড ও রঙ')}
          surface={pc.coverageSurface}
          onChange={(nextSurface) =>
            updatePc({
              coverageSurface: nextSurface,
              coverageCardBgColor: nextSurface.solidColor,
            })
          }
          textColor={pc.coverageTextColor || '#0F172A'}
          mutedTextColor={pc.coverageMutedTextColor || '#334155'}
          borderColor={pc.coverageBorderColor || '#C5CBD4'}
          onColorsChange={(colors) =>
            updatePc({
              ...(colors.textColor ? { coverageTextColor: colors.textColor } : {}),
              ...(colors.mutedTextColor ? { coverageMutedTextColor: colors.mutedTextColor } : {}),
              ...(colors.borderColor ? { coverageBorderColor: colors.borderColor } : {}),
            })
          }
        />
      )}

      <div className="rounded-xl border border-[#DCE0E6] bg-[#FCFBF8] p-3.5 space-y-2.5">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <div>
            <label className="block text-[11px] font-bold text-[#1E293B] mb-1">
              {t('Card Title (EN)', 'শিরোনাম (ইংরেজি)')}
            </label>
            <input
              type="text"
              value={pc.coverageTitleEn}
              onChange={(e) => updatePc({ coverageTitleEn: e.target.value })}
              className="w-full min-h-[42px] px-3 py-2 bg-[#F6F4EF] border border-[#C5CBD4] rounded-xl text-xs font-bold"
            />
          </div>
          <div>
            <label className="block text-[11px] font-bold text-[#1E293B] mb-1">
              {t('Card Title (BN)', 'শিরোনাম (বাংলা)')}
            </label>
            <input
              type="text"
              value={pc.coverageTitleBn}
              onChange={(e) => updatePc({ coverageTitleBn: e.target.value })}
              className="w-full min-h-[42px] px-3 py-2 bg-[#F6F4EF] border border-[#C5CBD4] rounded-xl text-xs"
            />
          </div>
        </div>
        <label className="flex items-center gap-2 min-h-[44px] px-3 py-2 rounded-xl bg-[#F6F4EF] border border-[#DCE0E6] text-xs font-semibold text-[#1E293B] cursor-pointer">
          <input
            type="checkbox"
            checked={pc.showBottomLinks}
            onChange={(e) => updatePc({ showBottomLinks: e.target.checked })}
            className="w-4 h-4 accent-[#1E293B]"
          />
          <span>{t('Show Bottom About & Contact Links', 'নিচে আমাদের সম্পর্কে ও যোগাযোগ লিংক দেখান')}</span>
        </label>
      </div>

      <div className="rounded-xl border border-[#DCE0E6] bg-[#FCFBF8] p-3.5 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-extrabold text-[#0F172A]">
            {t('Delivery Zone Cards', 'ডেলিভারি জোন কার্ডসমূহ')}
          </span>
          <button
            type="button"
            onClick={() =>
              updatePc({
                zones: [
                  ...pc.zones,
                  {
                    id: `zone_${Date.now()}`,
                    icon: 'truck',
                    titleEn: 'New Delivery Zone',
                    titleBn: 'নতুন ডেলিভারি জোন',
                    badgeText: 'Active',
                    badgeBgColor: '#2C3A52',
                    badgeTextColor: '#FCFBF8',
                    descriptionEn: 'Coverage details.',
                    descriptionBn: 'ডেলিভারি এলাকার বিবরণ।',
                    bgColor: '#E8ECF2',
                    textColor: '#0F172A',
                    borderColor: '#C5CBD4',
                    visible: true,
                  },
                ],
              })
            }
            className="min-h-[40px] px-3 py-1.5 rounded-xl bg-[#EFECE6] hover:bg-[#E2DFD7] text-[#0F172A] border border-[#DCE0E6] text-xs font-bold flex items-center gap-1 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" /> {t('Add Zone', 'জোন যোগ করুন')}
          </button>
        </div>

        {pc.zones.map((zone, idx) => (
          <div
            key={zone.id}
            className={`p-3 rounded-xl border space-y-2.5 ${
              zone.visible
                ? 'bg-[#F6F4EF] border-[#DCE0E6]'
                : 'bg-[#EFECE6] border-[#DCE0E6] opacity-70'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-extrabold text-[#0F172A] truncate">
                {t(zone.titleEn, zone.titleBn)}
              </span>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() =>
                    updatePc({
                      zones: pc.zones.map((z, i) =>
                        i === idx ? { ...z, visible: !z.visible } : z
                      ),
                    })
                  }
                  className="min-h-[40px] min-w-[40px] rounded-lg border border-[#DCE0E6] bg-[#FCFBF8] inline-flex items-center justify-center cursor-pointer"
                  title={zone.visible ? t('Hide Zone', 'লুকান') : t('Show Zone', 'দেখান')}
                  aria-label={zone.visible ? t('Hide Zone', 'লুকান') : t('Show Zone', 'দেখান')}
                >
                  {zone.visible ? (
                    <Eye className="w-4 h-4 text-emerald-700" />
                  ) : (
                    <EyeOff className="w-4 h-4 text-[#64748B]" />
                  )}
                </button>
                <ConfirmDeleteButton
                  compact
                  onConfirm={() =>
                    updatePc({ zones: pc.zones.filter((_, i) => i !== idx) })
                  }
                  title={t('Delete Zone', 'জোন মুছুন')}
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <input
                type="text"
                value={zone.titleEn}
                onChange={(e) =>
                  updatePc({
                    zones: pc.zones.map((z, i) =>
                      i === idx ? { ...z, titleEn: e.target.value } : z
                    ),
                  })
                }
                placeholder={t('Zone Title (EN)', 'জোন নাম (ইংরেজি)')}
                className="min-h-[42px] px-3 py-2 bg-[#FCFBF8] border border-[#C5CBD4] rounded-xl text-xs font-bold"
              />
              <input
                type="text"
                value={zone.titleBn}
                onChange={(e) =>
                  updatePc({
                    zones: pc.zones.map((z, i) =>
                      i === idx ? { ...z, titleBn: e.target.value } : z
                    ),
                  })
                }
                placeholder={t('Zone Title (BN)', 'জোন নাম (বাংলা)')}
                className="min-h-[42px] px-3 py-2 bg-[#FCFBF8] border border-[#C5CBD4] rounded-xl text-xs"
              />
              <input
                type="text"
                value={zone.badgeText}
                onChange={(e) =>
                  updatePc({
                    zones: pc.zones.map((z, i) =>
                      i === idx ? { ...z, badgeText: e.target.value } : z
                    ),
                  })
                }
                placeholder={t('Short Tag (e.g. Oxygen, CTG)', 'সংক্ষিপ্ত ট্যাগ')}
                className="sm:col-span-2 min-h-[42px] px-3 py-2 bg-[#FCFBF8] border border-[#C5CBD4] rounded-xl text-xs"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <textarea
                rows={2}
                value={zone.descriptionEn}
                onChange={(e) =>
                  updatePc({
                    zones: pc.zones.map((z, i) =>
                      i === idx ? { ...z, descriptionEn: e.target.value } : z
                    ),
                  })
                }
                placeholder={t('Description (EN)', 'বিবরণ (ইংরেজি)')}
                className="w-full px-3 py-2 bg-[#FCFBF8] border border-[#C5CBD4] rounded-xl text-xs"
              />
              <textarea
                rows={2}
                value={zone.descriptionBn}
                onChange={(e) =>
                  updatePc({
                    zones: pc.zones.map((z, i) =>
                      i === idx ? { ...z, descriptionBn: e.target.value } : z
                    ),
                  })
                }
                placeholder={t('Description (BN)', 'বিবরণ (বাংলা)')}
                className="w-full px-3 py-2 bg-[#FCFBF8] border border-[#C5CBD4] rounded-xl text-xs"
              />
            </div>

            {editMode === 'advanced' && (
              <div className="grid grid-cols-2 gap-2 pt-1">
                <ColorPickerField
                  label={t('Zone Fill', 'জোন ব্যাকগ্রাউন্ড')}
                  value={zone.bgColor}
                  onChange={(val) =>
                    updatePc({
                      zones: pc.zones.map((z, i) =>
                        i === idx ? { ...z, bgColor: val } : z
                      ),
                    })
                  }
                />
                <ColorPickerField
                  label={t('Zone Text', 'জোন লেখা')}
                  value={zone.textColor}
                  onChange={(val) =>
                    updatePc({
                      zones: pc.zones.map((z, i) =>
                        i === idx ? { ...z, textColor: val } : z
                      ),
                    })
                  }
                />
                <ColorPickerField
                  label={t('Tag Fill', 'ট্যাগ ব্যাকগ্রাউন্ড')}
                  value={zone.badgeBgColor}
                  onChange={(val) =>
                    updatePc({
                      zones: pc.zones.map((z, i) =>
                        i === idx ? { ...z, badgeBgColor: val } : z
                      ),
                    })
                  }
                />
                <ColorPickerField
                  label={t('Tag Text', 'ট্যাগ লেখা')}
                  value={zone.badgeTextColor}
                  onChange={(val) =>
                    updatePc({
                      zones: pc.zones.map((z, i) =>
                        i === idx ? { ...z, badgeTextColor: val } : z
                      ),
                    })
                  }
                />
              </div>
            )}
          </div>
        ))}
      </div>

      {editMode === 'quick' && <QuickModeAppearanceHint onOpenAdvanced={onOpenAdvanced} />}
    </div>
  );
};

export const FooterInspector: React.FC<{
  config: HomepageCustomizationConfig;
  updateConfig: (fn: (prev: HomepageCustomizationConfig) => HomepageCustomizationConfig) => void;
  editMode?: StudioEditMode;
  onOpenAdvanced?: () => void;
  shopSettings?: any;
  onNavigateTab?: (tab: AdminSetupNavigateTarget) => void;
}> = ({
  config,
  updateConfig,
  editMode = 'quick',
  onOpenAdvanced,
  shopSettings,
  onNavigateTab,
}) => {
  const { t, lang } = useTailor();
  const f = config.footer;
  const updateFooter = (patch: Partial<HomepageCustomizationConfig['footer']>) => {
    updateConfig((prev) => ({
      ...prev,
      footer: { ...prev.footer, ...patch },
    }));
  };

  const syncedLogoUrl = shopSettings?.brandLogoUrl?.trim() || '';
  const contact = resolveShopContact(shopSettings, lang);
  const syncedContactPreview = [
    {
      label: t('Hotline Phone', 'হটলাইন ফোন'),
      value: contact.phoneDisplay || '—',
    },
    {
      label: t('Support Email', 'সাপোর্ট ইমেইল'),
      value: contact.email || '—',
    },
    {
      label: contact.hasSeparateShowroom
        ? t('Workshop & Shop Addresses', 'কারখানা ও শপের ঠিকানা')
        : t('Workshop & Shop Address', 'কারখানা ও শপের ঠিকানা'),
      value: t(contact.inlineAddressEn, contact.inlineAddressBn) || '—',
    },
    {
      label: t('Business Hours', 'দোকানের সময়সূচি'),
      value: t(contact.hoursEn, contact.hoursBn) || '—',
    },
  ];

  return (
    <div className="space-y-4">
      <div className="flex items-start justify-between gap-2">
        <div>
          <h3 className="text-sm font-extrabold text-[#0F172A] flex items-center gap-1.5">
            <Footprints className="w-4 h-4 text-[#1E293B]" />
            <span>{t('Site Footer', 'ওয়েবসাইটের ফুটার')}</span>
          </h3>
          <p className="text-xs text-[#475569] mt-0.5">
            {t(
              'Edit footer brand description and visible columns. Contact details and logo stay auto-synced.',
              'ফুটারের বর্ণনা ও কলাম সাজান। লোগো, ফোন ও ইমেইল মূল সেটিংস থেকে অটো-সিঙ্ক থাকবে।'
            )}
          </p>
        </div>
        <label className="flex items-center gap-2 min-h-[40px] px-3 rounded-xl bg-[#FCFBF8] border border-[#DCE0E6] text-xs font-bold text-[#0F172A] cursor-pointer shrink-0">
          <input
            type="checkbox"
            checked={f.visible}
            onChange={(e) => updateFooter({ visible: e.target.checked })}
            className="w-4 h-4 accent-[#1E293B]"
          />
          <span>{t('Show', 'দেখান')}</span>
        </label>
      </div>

      {/* Auto-Synced Contact Details Notice */}
      <SyncedSettingsNotice
        title={t(
          'Contact Details Auto-Synced from Shop & Messages',
          'ফোন, ইমেইল ও ঠিকানা "দোকান ও বার্তা" থেকে অটো-সিঙ্ককৃত'
        )}
        description={t(
          'Edit your phone, email, address, or shop hours once in Shop & Messages and the footer updates automatically.',
          'দোকান ও বার্তা ট্যাবে একবার পরিবর্তন করলেই ফুটারের সব যোগাযোগের তথ্য স্বয়ংক্রিয়ভাবে আপডেট হবে।'
        )}
        previewItems={syncedContactPreview}
        actionLabel={t('Edit in Shop & Messages', 'দোকান ও বার্তায় পরিবর্তন করুন')}
        onAction={onNavigateTab ? () => onNavigateTab('operations') : undefined}
      />

      {/* Auto-Synced Logo Notice */}
      <SyncedSettingsNotice
        title={t('Footer Logo Auto-Synced from Brand & Policies', 'ফুটার লোগো "ব্র্যান্ড ও নীতিমালা" থেকে অটো-সিঙ্ককৃত')}
        description={t(
          'Your brand logo stays consistent in both Header and Footer.',
          'হেডার ও ফুটারে একই ব্র্যান্ড লোগো স্বয়ংক্রিয়ভাবে দেখাবে।'
        )}
        previewImageUrl={syncedLogoUrl || undefined}
        actionLabel={t('Change Logo in Brand & Policies', 'ব্র্যান্ড ও নীতিমালায় লোগো বদলান')}
        onAction={onNavigateTab ? () => onNavigateTab('brand_policies') : undefined}
      />

      {editMode === 'advanced' && (
        <SurfaceBackgroundEditor
          title={t('Footer Background & Text Colors', 'ফুটারের ব্যাকগ্রাউন্ড ও লেখার রঙ')}
          surface={f.surfaceBackground}
          onChange={(nextSurface) =>
            updateFooter({
              surfaceBackground: nextSurface,
              bgColor: nextSurface.solidColor,
            })
          }
          textColor={f.textColor}
          mutedTextColor={f.mutedTextColor || f.textColor}
          borderColor={f.borderColor}
          onColorsChange={(colors) =>
            updateFooter({
              ...(colors.textColor ? { textColor: colors.textColor } : {}),
              ...(colors.mutedTextColor ? { mutedTextColor: colors.mutedTextColor } : {}),
              ...(colors.borderColor ? { borderColor: colors.borderColor } : {}),
            })
          }
        />
      )}

      <div className="rounded-xl border border-[#DCE0E6] bg-[#FCFBF8] p-3.5 space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <div className={editMode === 'quick' ? 'sm:col-span-2' : ''}>
            <label className="block text-[11px] font-bold text-[#1E293B] mb-1">
              {t('Footer Brand Title', 'ফুটারে ব্র্যান্ডের নাম')}
            </label>
            <input
              type="text"
              value={f.brandTitle}
              onChange={(e) => updateFooter({ brandTitle: e.target.value })}
              className="w-full min-h-[42px] px-3 py-2 bg-[#F6F4EF] border border-[#C5CBD4] rounded-xl text-xs font-bold"
            />
          </div>
          {editMode === 'advanced' && (
            <div>
              <label className="block text-[11px] font-bold text-[#1E293B] mb-1">
                {t('Footer Padding', 'ফুটারের উচ্চতা')}
              </label>
              <select
                value={f.paddingSize || 'standard'}
                onChange={(e) =>
                  updateFooter({
                    paddingSize: e.target.value as 'compact' | 'standard' | 'spacious',
                  })
                }
                className="w-full min-h-[42px] px-2.5 py-2 bg-[#F6F4EF] border border-[#C5CBD4] rounded-xl text-xs"
              >
                <option value="compact">{t('Compact', 'কমপ্যাক্ট')}</option>
                <option value="standard">{t('Standard', 'স্ট্যান্ডার্ড')}</option>
                <option value="spacious">{t('Spacious', 'প্রশস্ত')}</option>
              </select>
            </div>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <div>
            <label className="block text-[11px] font-bold text-[#1E293B] mb-1">
              {t('Footer Description (EN)', 'ফুটার বর্ণনা (ইংরেজি)')}
            </label>
            <textarea
              rows={2}
              value={f.descriptionEn}
              onChange={(e) => updateFooter({ descriptionEn: e.target.value })}
              className="w-full px-3 py-2 bg-[#F6F4EF] border border-[#C5CBD4] rounded-xl text-xs"
            />
          </div>
          <div>
            <label className="block text-[11px] font-bold text-[#1E293B] mb-1">
              {t('Footer Description (BN)', 'ফুটার বর্ণনা (বাংলা)')}
            </label>
            <textarea
              rows={2}
              value={f.descriptionBn}
              onChange={(e) => updateFooter({ descriptionBn: e.target.value })}
              className="w-full px-3 py-2 bg-[#F6F4EF] border border-[#C5CBD4] rounded-xl text-xs"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1">
          <label className="flex items-center gap-2 min-h-[44px] px-3 py-2 rounded-xl bg-[#F6F4EF] border border-[#DCE0E6] text-xs font-semibold text-[#1E293B] cursor-pointer">
            <input
              type="checkbox"
              checked={f.showLegalCol}
              onChange={(e) => updateFooter({ showLegalCol: e.target.checked })}
              className="w-4 h-4 accent-[#1E293B]"
            />
            <span>{t('Legal Column', 'নীতিমালা কলাম')}</span>
          </label>
          <label className="flex items-center gap-2 min-h-[44px] px-3 py-2 rounded-xl bg-[#F6F4EF] border border-[#DCE0E6] text-xs font-semibold text-[#1E293B] cursor-pointer">
            <input
              type="checkbox"
              checked={f.showCompanyCol}
              onChange={(e) => updateFooter({ showCompanyCol: e.target.checked })}
              className="w-4 h-4 accent-[#1E293B]"
            />
            <span>{t('Company Column', 'প্রতিষ্ঠান কলাম')}</span>
          </label>
          <label className="flex items-center gap-2 min-h-[44px] px-3 py-2 rounded-xl bg-[#F6F4EF] border border-[#DCE0E6] text-xs font-semibold text-[#1E293B] cursor-pointer">
            <input
              type="checkbox"
              checked={f.showHotlineCol}
              onChange={(e) => updateFooter({ showHotlineCol: e.target.checked })}
              className="w-4 h-4 accent-[#1E293B]"
            />
            <span>{t('Hotline Column', 'হটলাইন কলাম')}</span>
          </label>
        </div>
      </div>

      {editMode === 'quick' && <QuickModeAppearanceHint onOpenAdvanced={onOpenAdvanced} />}
    </div>
  );
};
