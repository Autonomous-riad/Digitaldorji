import React, { useState } from 'react';
import {
  HomepageCustomizationConfig,
  StudioZoneId,
} from '../../../data/defaultHomepageConfig';
import { resolveFontFamilyCss, resolveSurfaceStyle } from '../../../utils/surfaceStyles';
import { Header } from '../../Header';
import { HomePage } from '../../HomePage';
import { Footer } from '../../Footer';
import { Monitor, Smartphone, MousePointerClick } from 'lucide-react';

interface HomepageLivePreviewProps {
  config: HomepageCustomizationConfig;
  selectedZone: StudioZoneId;
  onSelectZone: (zone: StudioZoneId) => void;
}

const QUICK_ZONES: { id: StudioZoneId; label: string }[] = [
  { id: 'theme', label: 'Page Background & Fonts' },
  { id: 'header', label: 'Header' },
  { id: 'hero', label: 'Hero Banner' },
  { id: 'hero_card', label: 'Hero Card' },
  { id: 'divisions', label: 'Divisions' },
  { id: 'process_card', label: 'Process Card' },
  { id: 'coverage_card', label: 'Coverage Card' },
  { id: 'footer', label: 'Footer' },
];

export const HomepageLivePreview: React.FC<HomepageLivePreviewProps> = ({
  config,
  selectedZone,
  onSelectZone,
}) => {
  const [viewport, setViewport] = useState<'desktop' | 'mobile'>('desktop');

  const pageSurfaceStyle = resolveSurfaceStyle(
    config.pageTheme.surfaceBackground,
    config.pageTheme.pageBgColor
  );
  const pageBodyFont = resolveFontFamilyCss(config.pageTheme.bodyFont);

  return (
    <div className="flex flex-col h-full bg-slate-100 border-r border-slate-200">
      {/* Preview Frame Top Controls */}
      <div className="bg-white border-b border-slate-200 px-3 py-2.5 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="inline-flex items-center gap-1.5 text-xs font-extrabold text-slate-900">
            <MousePointerClick className="w-3.5 h-3.5 text-indigo-700" />
            <span>Live Storefront Canvas</span>
          </span>
          <span className="hidden sm:inline text-[11px] text-slate-500 font-medium">
            Click any section below to customize it
          </span>
        </div>

        <div className="flex items-center gap-1 p-0.5 bg-slate-100 rounded-lg border border-slate-200">
          <button
            type="button"
            onClick={() => setViewport('desktop')}
            className={`px-2.5 py-1 rounded-md text-xs font-bold flex items-center gap-1 cursor-pointer transition-colors ${
              viewport === 'desktop'
                ? 'bg-white text-slate-950 shadow-2xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Monitor className="w-3.5 h-3.5" />
            <span>Desktop</span>
          </button>
          <button
            type="button"
            onClick={() => setViewport('mobile')}
            className={`px-2.5 py-1 rounded-md text-xs font-bold flex items-center gap-1 cursor-pointer transition-colors ${
              viewport === 'mobile'
                ? 'bg-white text-slate-950 shadow-2xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Smartphone className="w-3.5 h-3.5" />
            <span>Mobile</span>
          </button>
        </div>
      </div>

      {/* Quick Focus Jump Bar (All 5 Selected Elements + Page Theme) */}
      <div className="bg-slate-50 border-b border-slate-200 px-3 py-1.5 flex items-center gap-1.5 overflow-x-auto no-scrollbar">
        {QUICK_ZONES.map((z) => {
          const active = selectedZone === z.id;
          return (
            <button
              key={z.id}
              type="button"
              onClick={() => onSelectZone(z.id)}
              className={`px-2.5 py-1 rounded-md text-[11px] font-bold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                active
                  ? 'bg-indigo-700 text-white shadow-2xs'
                  : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-100'
              }`}
            >
              {z.label}
            </button>
          );
        })}
      </div>

      {/* Interactive Scrollable Preview Viewport */}
      <div className="flex-1 overflow-auto p-3 sm:p-4 flex justify-center items-start">
        <div
          onClick={() => onSelectZone('theme')}
          style={{
            ...pageSurfaceStyle,
            color: config.pageTheme.primaryTextColor,
            fontFamily: pageBodyFont,
          }}
          className={`min-h-[640px] flex flex-col rounded-2xl border border-slate-300 shadow-md overflow-hidden transition-all duration-200 ${
            viewport === 'mobile' ? 'w-[390px] max-w-full' : 'w-full'
          }`}
        >
          <Header
            configOverride={config}
            previewMode
            selectedZone={selectedZone}
            onSelectZone={onSelectZone}
          />

          <main
            className={`flex-1 ${
              config.pageTheme.containerWidth || 'max-w-7xl'
            } w-full mx-auto px-3 sm:px-6 py-4 sm:py-6`}
          >
            <HomePage
              configOverride={config}
              previewMode
              selectedZone={selectedZone}
              onSelectZone={onSelectZone}
            />
          </main>

          <Footer
            configOverride={config}
            previewMode
            selectedZone={selectedZone}
            onSelectZone={onSelectZone}
          />
        </div>
      </div>
    </div>
  );
};
