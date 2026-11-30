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
import {
  ExternalLink,
  Footprints,
  Layout,
  MapPin,
  Navigation,
  Palette,
  Redo2,
  RotateCcw,
  Save,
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
}

export const HomepageVisualBuilder: React.FC<HomepageVisualBuilderProps> = ({
  value,
  onChange,
  onSaveNow,
  saving = false,
}) => {
  const { t } = useTailor();
  const config = mergeHomepageConfig(value);

  const [selectedZone, setSelectedZone] = useState<StudioZoneId>('hero');
  const [past, setPast] = useState<HomepageCustomizationConfig[]>([]);
  const [future, setFuture] = useState<HomepageCustomizationConfig[]>([]);
  const [confirmReset, setConfirmReset] = useState(false);

  const updateConfig = (
    updater: (prev: HomepageCustomizationConfig) => HomepageCustomizationConfig
  ) => {
    const next = updater(config);
    setPast((prev) => [...prev.slice(-19), config]);
    setFuture([]);
    onChange(next);
  };

  const handleUndo = () => {
    if (past.length === 0) return;
    const previous = past[past.length - 1];
    setPast((prev) => prev.slice(0, -1));
    setFuture((prev) => [config, ...prev.slice(0, 19)]);
    onChange(previous);
  };

  const handleRedo = () => {
    if (future.length === 0) return;
    const next = future[0];
    setFuture((prev) => prev.slice(1));
    setPast((prev) => [...prev.slice(-19), config]);
    onChange(next);
  };

  const inspectorTabs: {
    id: StudioZoneId;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }[] = [
    { id: 'sections', label: 'Sections', icon: Layout },
    { id: 'theme', label: 'Page & Fonts', icon: Palette },
    { id: 'header', label: 'Header', icon: Navigation },
    { id: 'hero', label: 'Hero', icon: Sparkles },
    { id: 'hero_card', label: 'Hero Card', icon: Store },
    { id: 'divisions', label: 'Divisions', icon: Layers },
    { id: 'process_card', label: 'Process Card', icon: Workflow },
    { id: 'coverage_card', label: 'Coverage Card', icon: MapPin },
    { id: 'footer', label: 'Footer', icon: Footprints },
  ];

  const activeCustomSection = selectedZone.startsWith('section:')
    ? config.sections.find((s) => s.id === selectedZone.replace('section:', ''))
    : undefined;

  return (
    <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden flex flex-col">
      {/* Top Studio Action Bar */}
      <div className="bg-slate-950 text-white px-4 py-3 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="space-y-0.5">
          <h2 className="text-sm sm:text-base font-extrabold tracking-tight flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-amber-300 shrink-0" />
            <span>
              {t(
                'Live Homepage & Background Studio',
                'লাইভ হোমপেজ ও ব্যাকগ্রাউন্ড কাস্টমাইজেশন স্টুডিও'
              )}
            </span>
          </h2>
          <p className="text-[11px] text-slate-300">
            {t(
              'Click any area in the live preview to customize its background (solid, gradient, image + overlay), typography, sizing, or add new sections.',
              'প্রিভিউয়ের যেকোনো অংশে ক্লিক করে ব্যাকগ্রাউন্ড, ফন্ট, সাইজ এবং নতুন সেকশন পরিবর্তন করুন।'
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <div className="flex items-center gap-1 bg-white/10 p-1 rounded-xl border border-white/15">
            <button
              type="button"
              disabled={past.length === 0}
              onClick={handleUndo}
              className="p-1.5 rounded-lg hover:bg-white/15 disabled:opacity-35 cursor-pointer"
              title="Undo last change"
            >
              <Undo2 className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              disabled={future.length === 0}
              onClick={handleRedo}
              className="p-1.5 rounded-lg hover:bg-white/15 disabled:opacity-35 cursor-pointer"
              title="Redo change"
            >
              <Redo2 className="w-3.5 h-3.5" />
            </button>
          </div>

          <a
            href="/"
            target="_blank"
            rel="noreferrer"
            className="px-3 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-white border border-white/20 text-xs font-bold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            <span>{t('Open Live Site', 'লাইভ সাইট')}</span>
          </a>

          {!confirmReset ? (
            <button
              type="button"
              onClick={() => setConfirmReset(true)}
              className="px-3 py-2 rounded-xl bg-rose-500/20 hover:bg-rose-500/30 text-rose-200 border border-rose-400/30 text-xs font-bold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>{t('Reset Default', 'ডিফল্ট')}</span>
            </button>
          ) : (
            <div className="flex items-center gap-1.5 bg-rose-950/90 border border-rose-400 px-2.5 py-1 rounded-xl">
              <span className="text-[11px] font-bold text-rose-200">Reset all?</span>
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
                className="px-2 py-1 bg-rose-600 hover:bg-rose-700 text-white rounded-lg text-[11px] font-bold cursor-pointer"
              >
                Confirm
              </button>
              <button
                type="button"
                onClick={() => setConfirmReset(false)}
                className="px-2 py-1 bg-slate-700 hover:bg-slate-600 text-white rounded-lg text-[11px] font-bold cursor-pointer"
              >
                Cancel
              </button>
            </div>
          )}

          <button
            type="button"
            disabled={saving}
            onClick={() => onSaveNow(config)}
            className="px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-600 text-slate-950 font-extrabold text-xs flex items-center gap-1.5 shadow-sm cursor-pointer whitespace-nowrap"
          >
            <Save className="w-3.5 h-3.5" />
            <span>{saving ? 'Publishing...' : t('Save & Publish Live', 'সেভ ও পাবলিশ')}</span>
          </button>
        </div>
      </div>

      {/* Side-by-Side Live Preview + Contextual Inspector */}
      <div className="grid grid-cols-1 xl:grid-cols-12 min-h-[760px]">
        {/* Left/Center Live Interactive Preview */}
        <div className="xl:col-span-7 min-h-[540px] xl:max-h-[820px] flex flex-col">
          <HomepageLivePreview
            config={config}
            selectedZone={selectedZone}
            onSelectZone={(zone) => setSelectedZone(zone)}
          />
        </div>

        {/* Right Contextual Inspector Panel */}
        <div className="xl:col-span-5 bg-slate-50 flex flex-col xl:max-h-[820px]">
          {/* Compact Inspector Target Selector */}
          <div className="bg-white border-b border-slate-200 px-3 py-2 flex flex-wrap gap-1.5">
            {inspectorTabs.map((tab) => {
              const Icon = tab.icon;
              const isActive = selectedZone === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setSelectedZone(tab.id)}
                  className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold flex items-center gap-1 transition-all cursor-pointer whitespace-nowrap ${
                    isActive
                      ? 'bg-indigo-700 text-white shadow-2xs'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  <Icon className="w-3 h-3 shrink-0" />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>

          {/* Active Inspector Body */}
          <div className="flex-1 overflow-y-auto p-4 space-y-4">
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
                    className="text-xs font-bold text-indigo-700 hover:underline cursor-pointer"
                  >
                    ← Back to All Sections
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
