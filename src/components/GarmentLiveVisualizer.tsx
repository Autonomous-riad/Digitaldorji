import React, { Suspense, lazy, useCallback, useMemo, useState } from 'react';
import { GarmentItem, FabricDetails, StitchingSpecifications } from '../types/tailor';
import { Box, Info, Check, ShieldCheck, ArrowUpRight, Type, Loader2 } from 'lucide-react';
import { getGarmentSlug, GarmentSlug } from '../utils/garmentSlug';
import { VisualizerDefs } from './visualizer/VisualizerDefs';
import { ShirtVisualizer } from './visualizer/ShirtVisualizer';
import { PanjabiVisualizer } from './visualizer/PanjabiVisualizer';
import { TrouserVisualizer } from './visualizer/TrouserVisualizer';
import { PajamaVisualizer } from './visualizer/PajamaVisualizer';
import { ThreePieceVisualizer } from './visualizer/ThreePieceVisualizer';
import { BlouseVisualizer } from './visualizer/BlouseVisualizer';
import { KurtiVisualizer } from './visualizer/KurtiVisualizer';
import { BurkhaVisualizer } from './visualizer/BurkhaVisualizer';
import { KidsFrockVisualizer } from './visualizer/KidsFrockVisualizer';
import { MonogramOverlay } from './visualizer/MonogramOverlay';

const Garment3DViewport = lazy(() => import('./visualizer3d/Garment3DViewport'));

interface GarmentLiveVisualizerProps {
  garment: GarmentItem;
  selectedCustomizations: Record<string, string>;
  stitchingSpecs: StitchingSpecifications;
  fabricDetails: FabricDetails;
  t: (en: string, bn: string) => string;
  layout?: 'bottom-stage' | 'compact';
  onSelectGroup?: (groupId: string) => void;
}

export const GarmentLiveVisualizer: React.FC<GarmentLiveVisualizerProps> = ({
  garment,
  selectedCustomizations,
  stitchingSpecs,
  fabricDetails,
  t,
  layout = 'bottom-stage',
  onSelectGroup,
}) => {
  const [viewMode, setViewMode] = useState<'3d' | 'blueprint'>('3d');
  const [webglFailed, setWebglFailed] = useState(false);

  const handleWebGLUnavailable = useCallback(() => {
    setWebglFailed(true);
  }, []);

  // Identify the canonical garment slug
  const slug: GarmentSlug = getGarmentSlug(garment.slug || garment.id || garment.nameEn);

  // Merge garment group defaults with active selections so every visualizer always receives exact canonical option IDs
  const resolvedCustomizations = useMemo(() => {
    const merged: Record<string, string> = {};
    (garment.customizationGroups || []).forEach((group) => {
      merged[group.id] =
        selectedCustomizations[group.id] ||
        group.defaultOptionId ||
        group.options[0]?.id ||
        '';
    });
    return { ...merged, ...selectedCustomizations };
  }, [garment.customizationGroups, selectedCustomizations]);

  // Thread contrast color selection
  const threadOption = resolvedCustomizations['thread_contrast'] || 'tone_on_tone_matching';

  // Fabric color & tone styling
  const shopFabric = fabricDetails.fabricSource === 'shop_fabric' ? fabricDetails.selectedShopFabric : null;
  const baseColor = shopFabric
    ? shopFabric.colorHex
      ? shopFabric.colorHex
      : shopFabric.id.includes('navy')
      ? '#1E293B'
      : shopFabric.id.includes('white')
      ? '#FFFFFF'
      : shopFabric.id.includes('black')
      ? '#0F172A'
      : shopFabric.id.includes('sky') || shopFabric.id.includes('blue')
      ? '#BAE6FD'
      : shopFabric.id.includes('grey') || shopFabric.id.includes('gray')
      ? '#CBD5E1'
      : shopFabric.id.includes('maroon')
      ? '#881337'
      : shopFabric.id.includes('beige') || shopFabric.id.includes('cream')
      ? '#F5EBD6'
      : shopFabric.id.includes('emerald') || shopFabric.id.includes('green')
      ? '#065F46'
      : '#F1F5F9'
    : '#F8F7F4';

  const isDarkCloth = useMemo(() => {
    const hex = baseColor.replace('#', '');
    if (hex.length !== 6) return false;
    const r = parseInt(hex.slice(0, 2), 16);
    const g = parseInt(hex.slice(2, 4), 16);
    const b = parseInt(hex.slice(4, 6), 16);
    const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
    return luminance < 0.45;
  }, [baseColor]);

  // Real thread tint
  const stitchColor =
    threadOption === 'contrasting_white_thread'
      ? '#FFFFFF'
      : threadOption === 'contrasting_gold_thread'
      ? '#D97706'
      : threadOption === 'contrasting_navy_thread'
      ? '#1E3A8A'
      : isDarkCloth
      ? '#94A3B8'
      : '#64748B';

  // Sleeve / silhouette hints for adaptive monogram anchoring in 2D mode
  const sleeveVal =
    resolvedCustomizations['sleeve_length_style'] ||
    resolvedCustomizations['sleeve_style'] ||
    resolvedCustomizations['kids_sleeve'] ||
    resolvedCustomizations['frock_sleeve'] ||
    '';
  const abayaVal = resolvedCustomizations['abaya_style'] || resolvedCustomizations['burkha_cut'] || '';
  const hasHalfSleeve = sleeveVal.includes('half') || sleeveVal.includes('short');
  const hasSleeveless = sleeveVal.includes('sleeveless');
  const isKaftan = abayaVal.includes('kaftan') || abayaVal.includes('batwing');

  const svgViewMode: 'realistic' | 'blueprint' = viewMode === 'blueprint' ? 'blueprint' : 'realistic';

  // Render the garment specific 2D visualizer layer (used in 2D Specs or WebGL fallback)
  const renderGarmentLayer = () => {
    const commonProps = {
      customizations: resolvedCustomizations,
      stitchingSpecs,
      baseColor,
      stitchColor,
      isDarkCloth,
      viewMode: svgViewMode,
    };

    switch (slug) {
      case 'formal-shirt':
        return <ShirtVisualizer {...commonProps} />;
      case 'panjabi':
        return <PanjabiVisualizer {...commonProps} />;
      case 'formal-trouser':
        return <TrouserVisualizer {...commonProps} />;
      case 'pajama':
        return <PajamaVisualizer {...commonProps} />;
      case 'three-piece':
        return <ThreePieceVisualizer {...commonProps} />;
      case 'saree-blouse':
        return <BlouseVisualizer {...commonProps} />;
      case 'kurti':
        return <KurtiVisualizer {...commonProps} />;
      case 'burkha':
        return <BurkhaVisualizer {...commonProps} />;
      case 'kids-frock':
        return <KidsFrockVisualizer {...commonProps} />;
      default:
        return <ShirtVisualizer {...commonProps} />;
    }
  };

  const activeCustomizationGroups = garment.customizationGroups || [];
  const isHorizontal = layout === 'bottom-stage';
  const show3D = viewMode === '3d' && !webglFailed;

  return (
    <section
      id="live-garment-preview-stage"
      aria-label={t('Live 3D Garment Preview Studio', 'লাইভ ৩ডি পোশাক প্রিভিউ স্টুডিও')}
      className="bg-[#FCFBF8] rounded-2xl p-4 sm:p-6 text-[#1E2530] shadow-xs border border-[#DCE0E6] relative overflow-hidden scroll-mt-24"
    >
      {/* Header Bar (Zero-pill clean editorial typography + interactive 3D Studio / 2D Specs toggle) */}
      <div className="flex flex-wrap items-center justify-between gap-3 relative z-10 pb-3.5 border-b border-[#DCE0E6]">
        <div className="min-w-0">
          <div className="flex items-center gap-2 text-xs text-[#434C5E] font-medium flex-wrap">
            <span className="font-bold text-[#2C3A52]">
              {show3D
                ? t('3D Atelier Studio', '৩ডি অ্যাতেলিয়ের স্টুডিও')
                : t('2D Technical Specs', '২ডি টেকনিক্যাল স্পেক্স')}
            </span>
            <span aria-hidden="true">·</span>
            <span className="truncate">{t(garment.nameEn, garment.nameBn)}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">
              {activeCustomizationGroups.length} {t('parts configured', 'টি অংশ নির্ধারিত')}
            </span>
          </div>
          <h3 className="text-base sm:text-lg font-bold text-[#1E2530] font-serif-title mt-0.5">
            {t('Your Real-Time Bespoke 3D Preview', 'আপনার নির্বাচিত স্টাইলের বাস্তব ৩ডি প্রিভিউ')}
          </h3>
        </div>

        {/* Interactive View Mode Segmented Toggle */}
        <div className="flex items-center bg-[#EFECE6] p-1 rounded-xl border border-[#C5CBD4] shrink-0">
          <button
            type="button"
            onClick={() => setViewMode('3d')}
            className={`px-3 py-1.5 text-xs font-bold rounded-lg transition-colors flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
              viewMode === '3d'
                ? 'bg-[#2C3A52] text-[#FCFBF8] shadow-2xs'
                : 'text-[#434C5E] hover:text-[#1E2530]'
            }`}
          >
            <Box className="w-3.5 h-3.5" />
            <span>{webglFailed ? t('2D Studio', '২ডি স্টুডিও') : t('3D Studio', '৩ডি স্টুডিও')}</span>
          </button>
          <button
            type="button"
            onClick={() => setViewMode('blueprint')}
            className={`px-3 py-1.5 text-xs font-bold rounded-lg transition-colors flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
              viewMode === 'blueprint'
                ? 'bg-[#2C3A52] text-[#FCFBF8] shadow-2xs'
                : 'text-[#434C5E] hover:text-[#1E2530]'
            }`}
          >
            <Info className="w-3.5 h-3.5" />
            <span>{t('2D Specs', '২ডি স্পেক্স')}</span>
          </button>
        </div>
      </div>

      {/* Main Visualizer Layout (Balanced 2-column horizontal on desktop for bottom-stage) */}
      <div
        className={
          isHorizontal
            ? 'grid grid-cols-1 lg:grid-cols-12 gap-5 pt-4 items-stretch relative z-10'
            : 'space-y-3.5 pt-3.5 relative z-10'
        }
      >
        {/* Left: Interactive 3D Atelier Viewport OR 2D Technical Blueprint Canvas */}
        <div className={isHorizontal ? 'lg:col-span-6 xl:col-span-7 flex flex-col' : ''}>
          {show3D ? (
            <Suspense
              fallback={
                <div
                  className={`w-full ${
                    isHorizontal ? 'min-h-[380px] sm:min-h-[450px] lg:h-full' : 'aspect-[4/3] min-h-[320px]'
                  } bg-gradient-to-b from-[#232E42] via-[#2C3A52] to-[#1A2333] rounded-xl border border-[#9BA3B0]/60 flex flex-col items-center justify-center gap-2.5 text-[#E8ECF2]`}
                >
                  <Loader2 className="w-6 h-6 animate-spin text-[#D4A64A]" />
                  <span className="text-xs font-medium">
                    {t('Preparing 3D Tailor Studio...', '৩ডি টেইলার স্টুডিও প্রস্তুত হচ্ছে...')}
                  </span>
                </div>
              }
            >
              <Garment3DViewport
                slug={slug}
                gender={garment.gender}
                customizations={resolvedCustomizations}
                stitchingSpecs={stitchingSpecs}
                fabricDetails={fabricDetails}
                baseColor={baseColor}
                stitchColor={stitchColor}
                isDarkCloth={isDarkCloth}
                isHorizontal={isHorizontal}
                t={t}
                onWebGLUnavailable={handleWebGLUnavailable}
              />
            </Suspense>
          ) : (
            <div
              className={`w-full ${
                isHorizontal ? 'min-h-[380px] sm:min-h-[450px] lg:h-full' : 'aspect-[4/3] max-h-80'
              } bg-gradient-to-b from-[#232E42] via-[#2C3A52] to-[#1E2530] rounded-xl border border-[#9BA3B0]/70 p-4 pb-11 flex items-center justify-center relative shadow-inner overflow-hidden`}
            >
              {/* Subtle Studio Pedestal Lighting */}
              <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-64 h-64 bg-[#E8ECF2]/10 rounded-full blur-3xl pointer-events-none" />

              {/* Blueprint Grid Background in Specs mode */}
              {svgViewMode === 'blueprint' && (
                <svg className="absolute inset-0 w-full h-full pointer-events-none opacity-35">
                  <rect width="100%" height="100%" fill="url(#blueprintGrid)" />
                </svg>
              )}

              {/* Dynamic Layered Garment SVG + Live Monogram Overlay */}
              <div className="relative w-full h-full flex items-center justify-center">
                <svg
                  viewBox="0 0 500 560"
                  className={`w-full h-full ${
                    isHorizontal ? 'max-h-[360px] sm:max-h-[410px]' : 'max-h-[270px]'
                  } drop-shadow-[0_14px_22px_rgba(0,0,0,0.45)] select-none transition-opacity duration-200`}
                  xmlns="http://www.w3.org/2000/svg"
                >
                  <VisualizerDefs baseColor={baseColor} stitchColor={stitchColor} />
                  {renderGarmentLayer()}
                  <MonogramOverlay
                    slug={slug}
                    stitchingSpecs={stitchingSpecs}
                    isDarkCloth={isDarkCloth}
                    viewMode={svgViewMode}
                    hasHalfSleeve={hasHalfSleeve}
                    hasSleeveless={hasSleeveless}
                    isKaftan={isKaftan}
                  />
                </svg>
              </div>

              {/* Bottom Canvas Caption Bar */}
              <div className="absolute bottom-2.5 inset-x-2.5 flex items-center justify-between text-xs bg-[#1E2530]/95 px-3 py-1.5 rounded-lg border border-[#9BA3B0]/35 text-[#FCFBF8] z-20">
                <span className="text-[#E8ECF2] font-medium truncate flex items-center gap-2">
                  <span
                    className="w-3 h-3 rounded-full border border-[#C5CBD4] shrink-0"
                    style={{ backgroundColor: baseColor }}
                  />
                  <span className="truncate">
                    {shopFabric ? shopFabric.nameEn : t('Customer Own Fabric', 'গ্রাহকের নিজস্ব কাপড়')}
                  </span>
                </span>
                <span className="text-[#DCE0E6] font-semibold ml-3 shrink-0 flex items-center gap-1">
                  <Check className="w-3.5 h-3.5 text-emerald-400" />
                  {t('Synced', 'আপডেটেড')}
                </span>
              </div>
            </div>
          )}
        </div>

        {/* Right: Interactive Cut & Finish Summary Panel */}
        <div
          className={`${
            isHorizontal ? 'lg:col-span-6 xl:col-span-5' : ''
          } bg-[#F6F4EF] rounded-xl p-4 border border-[#DCE0E6] flex flex-col justify-between gap-3`}
        >
          <div className="space-y-2.5">
            <div className="flex items-center justify-between pb-2 border-b border-[#DCE0E6]">
              <h4 className="text-xs font-bold text-[#2C3A52] flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4 text-[#2C3A52]" />
                {t('Selected Cut & Finish', 'নির্বাচিত কাটিং ও ফিনিশিং')}
              </h4>
              {onSelectGroup && (
                <span className="text-[11px] text-[#5C6677] font-medium">
                  {t('Tap any row to edit', 'পরিবর্তন করতে ক্লিক করুন')}
                </span>
              )}
            </div>

            <div className="divide-y divide-[#DCE0E6] text-xs">
              {activeCustomizationGroups.length > 0 ? (
                activeCustomizationGroups.map((group, index) => {
                  const selectedKey =
                    resolvedCustomizations[group.id] ||
                    group.defaultOptionId ||
                    group.options[0]?.id ||
                    '';
                  const selectedOption =
                    group.options.find((opt) => opt.id === selectedKey) || group.options[0];

                  const rowContent = (
                    <>
                      <span className="text-[#434C5E] text-xs truncate">
                        {index + 1}. {t(group.titleEn, group.titleBn)}
                      </span>
                      <div className="flex items-center gap-2 shrink-0 max-w-[60%]">
                        <span className="font-bold text-[#1E2530] text-xs truncate">
                          {selectedOption ? t(selectedOption.labelEn, selectedOption.labelBn) : ''}
                        </span>
                        {selectedOption?.priceDelta ? (
                          <span className="text-[11px] text-[#2C3A52] font-mono tabular-nums font-bold shrink-0">
                            {selectedOption.priceDelta > 0 ? `+৳${selectedOption.priceDelta}` : `-৳${Math.abs(selectedOption.priceDelta)}`}
                          </span>
                        ) : null}
                        {onSelectGroup && (
                          <ArrowUpRight className="w-3.5 h-3.5 text-[#5C6677] group-hover:text-[#2C3A52] shrink-0 transition-colors" />
                        )}
                      </div>
                    </>
                  );

                  return onSelectGroup ? (
                    <button
                      key={group.id}
                      type="button"
                      onClick={() => onSelectGroup(group.id)}
                      className="w-full py-2.5 px-1.5 -mx-1.5 rounded-lg flex items-center justify-between gap-2 text-left hover:bg-[#EFECE6] transition-colors cursor-pointer group"
                    >
                      {rowContent}
                    </button>
                  ) : (
                    <div key={group.id} className="py-2 flex items-center justify-between gap-2">
                      {rowContent}
                    </div>
                  );
                })
              ) : (
                <div className="py-2 text-[#5C6677] text-xs italic">
                  {t('No customizations available for this item.', 'এই পোশাকের জন্য কোনো কাস্টমাইজেশন নেই।')}
                </div>
              )}

              {/* Active Monogram Row */}
              {stitchingSpecs.hasMonogram && (
                <div className="py-2.5 flex items-center justify-between gap-2">
                  <span className="text-[#434C5E] text-xs flex items-center gap-1.5">
                    <Type className="w-3.5 h-3.5 text-[#2C3A52]" />
                    {t('Monogram Embroidery', 'মনোগ্রাম সেলাই')}
                  </span>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="font-bold text-[#1E2530] text-xs font-mono tracking-wider">
                      {stitchingSpecs.monogramText?.trim() || 'MONO'}
                    </span>
                    <span className="text-[11px] text-[#2C3A52] font-mono tabular-nums font-bold">
                      +৳80
                    </span>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Quiet Master Tailor Assurance Footer inside Breakdown */}
          <div className="pt-2.5 border-t border-[#DCE0E6] text-[11px] text-[#434C5E] leading-relaxed">
            {t(
              'Every selected cut, neckline, sleeve, and finish shown above is printed directly on your master tailor cutting sheet.',
              'উপরে নির্বাচিত প্রতিটি কাটিং, গলা, হাতা ও ফিনিশিং সরাসরি মাস্টার টেইলারের কাটিং শিট-এ যুক্ত হবে।'
            )}
          </div>
        </div>
      </div>
    </section>
  );
};
