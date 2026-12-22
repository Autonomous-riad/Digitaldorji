import React, { useState } from 'react';
import {
  DEFAULT_HOMEPAGE_CONFIG,
  HomepageCustomizationConfig,
  mergeHomepageConfig,
  StudioZoneId,
} from '../../data/defaultHomepageConfig';
import { useTailor } from '../../context/TailorContext';
import { HomepageLivePreview } from './homepage-studio/HomepageLivePreview';
import {
  CustomSectionInspector,
  SectionsManagerPanel,
  ThemeInspector,
} from './homepage-studio/SectionsAndThemeInspectors';
import {
  CoverageCardInspector,
  DivisionsInspector,
  FooterInspector,
  HeaderInspector,
  HeroCardInspector,
  HeroInspector,
  ProcessCardInspector,
} from './homepage-studio/SurfaceZoneInspectors';
import { PromoSliderInspector } from './homepage-studio/PromoSliderInspector';
import {
  ArrowLeft,
  Eye,
  ExternalLink,
  Footprints,
  Layout,
  MapPin,
  Megaphone,
  Navigation,
  Palette,
  Redo2,
  RotateCcw,
  Save,
  SlidersHorizontal,
  Sparkles,
  Store,
  Undo2,
  Workflow,
  Layers,
} from 'lucide-react';

interface HomepageVisualBuilderProps {
  value?: Partial<HomepageCustomizationConfig> | null;
  onChange: (nextConfig: HomepageCustomizationConfig) => void;
  onSaveNow: (configToSave: HomepageCustomizationConfig) => Promise<void>;
  saving?: boolean;
  readOnly?: boolean;
  hasUnsavedChanges?: boolean;
}

export const HomepageVisualBuilder: React.FC<HomepageVisualBuilderProps> = ({
  value,
  onChange,
  onSaveNow,
  saving = false,
  readOnly = false,
  hasUnsavedChanges = false,
}) => {
  const { t } = useTailor();
  const config = mergeHomepageConfig(value);

  const [selectedZone, setSelectedZone] = useState<StudioZoneId>('hero');
  const [mobileView, setMobileView] = useState<'edit' | 'preview'>('edit');
  const [past, setPast] = useState<HomepageCustomizationConfig[]>([]);
  const [future, setFuture] = useState<HomepageCustomizationConfig[]>([]);
  const [confirmReset, setConfirmReset] = useState(false);

  const updateConfig = (
    updater: (prev: HomepageCustomizationConfig) => HomepageCustomizationConfig
  ) => {
    if (readOnly) return;
    const next = updater(config);
    setPast((prev) => [...prev.slice(-19), config]);
    setFuture([]);
    onChange(next);
  };

  const handleUndo = () => {
    if (readOnly || past.length === 0) return;
    const previous = past[past.length - 1];
    setPast((prev) => prev.slice(0, -1));
    setFuture((prev) => [config, ...prev.slice(0, 19)]);
    onChange(previous);
  };

  const handleRedo = () => {
    if (readOnly || future.length === 0) return;
    const next = future[0];
    setFuture((prev) => prev.slice(1));
    setPast((prev) => [...prev.slice(-19), config]);
    onChange(next);
  };

  const handleSelectZoneFromPreview = (zone: StudioZoneId) => {
    setSelectedZone(zone);
    setMobileView('edit');
  };

  const inspectorTabs: {
    id: StudioZoneId;
    labelEn: string;
    labelBn: string;
    icon: React.ComponentType<{ className?: string }>;
  }[] = [
    { id: 'sections', labelEn: 'Sections', labelBn: 'সেকশনসমূহ', icon: Layout },
    { id: 'theme', labelEn: 'Page & Fonts', labelBn: 'পেজ ও ফন্ট', icon: Palette },
    { id: 'header', labelEn: 'Header', labelBn: 'হেডার', icon: Navigation },
    { id: 'promo_slider', labelEn: 'Promo Banner', labelBn: 'প্রমো ব্যানার', icon: Megaphone },
    { id: 'hero', labelEn: 'Hero Banner', labelBn: 'হিরো ব্যানার', icon: Sparkles },
    { id: 'hero_card', labelEn: 'Hero Card', labelBn: 'হিরো কার্ড', icon: Store },
    { id: 'divisions', labelEn: 'Divisions', labelBn: 'বিভাগসমূহ', icon: Layers },
    { id: 'process_card', labelEn: 'Process Steps', labelBn: 'কাজের ধাপ', icon: Workflow },
    { id: 'coverage_card', labelEn: 'Coverage Area', labelBn: 'সার্ভিস এলাকা', icon: MapPin },
    { id: 'footer', labelEn: 'Footer', labelBn: 'ফুটার', icon: Footprints },
  ];

  const activeCustomSection = selectedZone.startsWith('section:')
    ? config.sections.find((s) => s.id === selectedZone.replace('section:', ''))
    : undefined;

  return (
    <div className="bg-[#FCFBF8] rounded-2xl border border-[#DCE0E6] overflow-hidden flex flex-col">
      {/* Top Studio Action Bar (Cream-Slate Atelier Theme) */}
      <div className="bg-[#FCFBF8] border-b border-[#DCE0E6] px-4 py-3.5 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="space-y-0.5 min-w-0">
          <h2 className="text-sm sm:text-base font-bold text-[#0F172A] flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-[#1E293B] shrink-0" />
            <span className="truncate">
              {t('Homepage & Theme Studio', 'হোমপেজ ও থিম কাস্টমাইজেশন স্টুডিও')}
            </span>
          </h2>
          <p className="text-xs text-[#475569]">
            {t(
              'Select a section below to customize backgrounds, typography, sizing, or add new blocks.',
              'নিচের যেকোনো অংশ বেছে ব্যাকগ্রাউন্ড, ফন্ট, সাইজ বা নতুন সেকশন সহজেই পরিবর্তন করুন।'
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {!readOnly && (
            <div className="flex items-center gap-1 bg-[#EFECE6] p-1 rounded-xl border border-[#DCE0E6]">
              <button
                type="button"
                disabled={past.length === 0}
                onClick={handleUndo}
                className="min-h-[36px] min-w-[36px] px-2 rounded-lg text-[#0F172A] hover:bg-[#FCFBF8] disabled:opacity-35 cursor-pointer flex items-center justify-center transition-colors"
                title={t('Undo last change', 'আগের ধাপে ফিরুন')}
                aria-label={t('Undo', 'আনডু')}
              >
                <Undo2 className="w-4 h-4" />
              </button>
              <button
                type="button"
                disabled={future.length === 0}
                onClick={handleRedo}
                className="min-h-[36px] min-w-[36px] px-2 rounded-lg text-[#0F172A] hover:bg-[#FCFBF8] disabled:opacity-35 cursor-pointer flex items-center justify-center transition-colors"
                title={t('Redo change', 'পুনরায় করুন')}
                aria-label={t('Redo', 'রিডু')}
              >
                <Redo2 className="w-4 h-4" />
              </button>
            </div>
          )}

          <a
            href="/"
            target="_blank"
            rel="noreferrer"
            className="min-h-[44px] px-3.5 py-2 rounded-xl bg-[#F6F4EF] hover:bg-[#EFECE6] text-[#0F172A] border border-[#DCE0E6] text-xs font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            <span>{t('Live Site', 'লাইভ সাইট')}</span>
          </a>

          {!readOnly && (
            !confirmReset ? (
              <button
                type="button"
                onClick={() => setConfirmReset(true)}
                className="min-h-[44px] px-3.5 py-2 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-800 border border-rose-200 text-xs font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>{t('Reset Default', 'ডিফল্ট রিসেট')}</span>
              </button>
            ) : (
              <div className="flex items-center gap-1.5 bg-rose-50 border border-rose-300 px-2.5 py-1 rounded-xl">
                <span className="text-xs font-semibold text-rose-900 whitespace-nowrap">
                  {t('Reset all?', 'সব রিসেট করবেন?')}
                </span>
                <button
                  type="button"
                  onClick={async () => {
                    const fresh = JSON.parse(JSON.stringify(DEFAULT_HOMEPAGE_CONFIG));
                    onChange(fresh);
                    setPast([]);
                    setFuture([]);
                    setConfirmReset(false);
                    await onSaveNow(fresh);
                  }}
                  className="min-h-[36px] px-3 py-1 bg-rose-700 hover:bg-rose-800 text-white rounded-lg text-xs font-semibold cursor-pointer whitespace-nowrap"
                >
                  {t('Confirm', 'নিশ্চিত')}
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmReset(false)}
                  className="min-h-[36px] px-3 py-1 bg-[#FCFBF8] hover:bg-[#EFECE6] text-[#334155] border border-[#C5CBD4] rounded-lg text-xs font-semibold cursor-pointer whitespace-nowrap"
                >
                  {t('Cancel', 'বাতিল')}
                </button>
              </div>
            )
          )}

          {!readOnly && (
            <button
              type="button"
              disabled={saving}
              onClick={() => onSaveNow(config)}
              className="min-h-[44px] px-4 py-2 rounded-xl bg-[#1E293B] hover:bg-[#0F172A] text-[#FCFBF8] font-semibold text-xs flex items-center gap-1.5 cursor-pointer disabled:opacity-50 whitespace-nowrap transition-colors"
            >
              <Save className="w-4 h-4" />
              <span>
                {saving
                  ? t('Publishing...', 'পাবলিশ হচ্ছে...')
                  : hasUnsavedChanges
                  ? t('Save & Publish*', 'সেভ ও পাবলিশ*')
                  : t('Save & Publish Live', 'সেভ ও পাবলিশ')}
              </span>
            </button>
          )}
        </div>
      </div>

      {/* Mobile & Tablet Mode Toggle (Edit Controls <-> Live Preview) */}
      <div className="xl:hidden bg-[#F6F4EF] border-b border-[#DCE0E6] px-3 py-2">
        <div className="grid grid-cols-2 gap-1.5 bg-[#EFECE6] p-1 rounded-xl border border-[#DCE0E6]">
          <button
            type="button"
            onClick={() => setMobileView('edit')}
            className={`min-h-[44px] px-3 py-2 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
              mobileView === 'edit'
                ? 'bg-[#1E293B] text-[#FCFBF8]'
                : 'text-[#334155] hover:text-[#0F172A]'
            }`}
          >
            <SlidersHorizontal className="w-4 h-4 shrink-0" />
            <span>{t('Edit Controls', 'এডিট করুন')}</span>
          </button>
          <button
            type="button"
            onClick={() => setMobileView('preview')}
            className={`min-h-[44px] px-3 py-2 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
              mobileView === 'preview'
                ? 'bg-[#1E293B] text-[#FCFBF8]'
                : 'text-[#334155] hover:text-[#0F172A]'
            }`}
          >
            <Eye className="w-4 h-4 shrink-0" />
            <span>{t('Live Preview', 'লাইভ প্রিভিউ')}</span>
          </button>
        </div>
      </div>

      {/* Side-by-Side on Desktop (xl:), Clean Mode Toggle on Mobile/Tablet */}
      <div className="grid grid-cols-1 xl:grid-cols-12 xl:min-h-[760px]">
        {/* Left/Center Live Interactive Preview */}
        <div
          className={`${
            mobileView === 'preview' ? 'flex' : 'hidden xl:flex'
          } xl:col-span-7 min-h-[540px] xl:max-h-[820px] flex-col`}
        >
          <HomepageLivePreview
            config={config}
            selectedZone={selectedZone}
            onSelectZone={handleSelectZoneFromPreview}
          />
        </div>

        {/* Right Contextual Inspector Panel */}
        <div
          className={`${
            mobileView === 'edit' ? 'flex' : 'hidden xl:flex'
          } xl:col-span-5 bg-[#F6F4EF] flex-col xl:max-h-[820px]`}
        >
          {/* Unified Single Zone Selector Bar (Horizontally Scrollable on Mobile, Wrap on Desktop) */}
          <div className="bg-[#FCFBF8] border-b border-[#DCE0E6] px-3 py-2.5 flex items-center xl:flex-wrap gap-1.5 overflow-x-auto no-scrollbar">
            {inspectorTabs.map((tab) => {
              const Icon = tab.icon;
              const isActive = selectedZone === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setSelectedZone(tab.id)}
                  className={`min-h-[40px] px-3 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    isActive
                      ? 'bg-[#1E293B] text-[#FCFBF8]'
                      : 'bg-[#F6F4EF] text-[#334155] border border-[#DCE0E6] hover:bg-[#EFECE6]'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  <span>{t(tab.labelEn, tab.labelBn)}</span>
                </button>
              );
            })}
          </div>

          {/* Active Inspector Body */}
          <div
            className={`flex-1 overflow-y-auto p-4 space-y-4 ${
              readOnly ? 'pointer-events-none opacity-75 select-none' : ''
            }`}
          >
            {selectedZone === 'sections' && (
              <SectionsManagerPanel
                config={config}
                updateConfig={updateConfig}
                onSelectZone={setSelectedZone}
              />
            )}

            {selectedZone === 'theme' && (
              <ThemeInspector config={config} updateConfig={updateConfig} />
            )}

            {selectedZone === 'header' && (
              <HeaderInspector config={config} updateConfig={updateConfig} />
            )}

            {selectedZone === 'promo_slider' && (
              <PromoSliderInspector config={config} updateConfig={updateConfig} />
            )}

            {selectedZone === 'hero' && (
              <HeroInspector config={config} updateConfig={updateConfig} />
            )}

            {selectedZone === 'hero_card' && (
              <HeroCardInspector config={config} updateConfig={updateConfig} />
            )}

            {selectedZone === 'divisions' && (
              <DivisionsInspector config={config} updateConfig={updateConfig} />
            )}

            {selectedZone === 'process_card' && (
              <ProcessCardInspector config={config} updateConfig={updateConfig} />
            )}

            {selectedZone === 'coverage_card' && (
              <CoverageCardInspector config={config} updateConfig={updateConfig} />
            )}

            {selectedZone === 'footer' && (
              <FooterInspector config={config} updateConfig={updateConfig} />
            )}

            {selectedZone.startsWith('section:') &&
              (activeCustomSection ? (
                <div className="space-y-3">
                  <button
                    type="button"
                    onClick={() => setSelectedZone('sections')}
                    className="min-h-[40px] px-3 py-1.5 rounded-xl bg-[#FCFBF8] border border-[#DCE0E6] text-xs font-semibold text-[#1E293B] hover:bg-[#EFECE6] inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    <span>{t('Back to All Sections', 'সব সেকশনে ফিরে যান')}</span>
                  </button>
                  <CustomSectionInspector
                    section={activeCustomSection}
                    config={config}
                    updateConfig={updateConfig}
                  />
                </div>
              ) : (
                <SectionsManagerPanel
                  config={config}
                  updateConfig={updateConfig}
                  onSelectZone={setSelectedZone}
                />
              ))}
          </div>
        </div>
      </div>
    </div>
  );
};
