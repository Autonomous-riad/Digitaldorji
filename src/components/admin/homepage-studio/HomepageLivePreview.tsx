import React, { useState } from 'react';
import {
  HomepageCustomizationConfig,
  StudioZoneId,
} from '../../../data/defaultHomepageConfig';
import { useTailor } from '../../../context/TailorContext';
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

export const HomepageLivePreview: React.FC<HomepageLivePreviewProps> = ({
  config,
  selectedZone,
  onSelectZone,
}) => {
  const { t, lang } = useTailor();
  const [viewport, setViewport] = useState<'desktop' | 'mobile'>(() =>
    typeof window !== 'undefined' && window.innerWidth < 768 ? 'mobile' : 'desktop'
  );

  const pageSurfaceStyle = resolveSurfaceStyle(
    config.pageTheme.surfaceBackground,
    config.pageTheme.pageBgColor
  );
  const pageBodyFont = resolveFontFamilyCss(config.pageTheme.bodyFont, lang);

  return (
    <div className="flex flex-col h-full bg-[#F6F4EF] xl:border-r border-[#DCE0E6]">
      {/* Preview Frame Top Controls */}
      <div className="bg-[#FCFBF8] border-b border-[#DCE0E6] px-3 sm:px-4 py-2.5 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <MousePointerClick className="w-4 h-4 text-[#1E293B] shrink-0" />
          <div className="min-w-0">
            <span className="text-xs font-bold text-[#0F172A] block truncate">
              {t('Live Storefront Preview', 'লাইভ স্টোরফ্রন্ট প্রিভিউ')}
            </span>
            <span className="text-[11px] text-[#475569] hidden sm:block truncate">
              {t(
                'Tap any section below to jump directly to its settings',
                'নিচের যেকোনো অংশে ক্লিক করে সরাসরি সেটি এডিট করুন'
              )}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-1 p-1 bg-[#EFECE6] rounded-xl border border-[#DCE0E6] shrink-0">
          <button
            type="button"
            onClick={() => setViewport('desktop')}
            className={`min-h-[40px] px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap ${
              viewport === 'desktop'
                ? 'bg-[#1E293B] text-[#FCFBF8]'
                : 'text-[#334155] hover:text-[#0F172A]'
            }`}
          >
            <Monitor className="w-3.5 h-3.5 shrink-0" />
            <span>{t('Desktop', 'ডেস্কটপ')}</span>
          </button>
          <button
            type="button"
            onClick={() => setViewport('mobile')}
            className={`min-h-[40px] px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap ${
              viewport === 'mobile'
                ? 'bg-[#1E293B] text-[#FCFBF8]'
                : 'text-[#334155] hover:text-[#0F172A]'
            }`}
          >
            <Smartphone className="w-3.5 h-3.5 shrink-0" />
            <span>{t('Mobile', 'মোবাইল')}</span>
          </button>
        </div>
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
          className={`min-h-[560px] flex flex-col rounded-2xl border border-[#C5CBD4] shadow-sm overflow-hidden transition-all duration-200 ${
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
