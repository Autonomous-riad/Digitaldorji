import React, { useMemo, useState } from 'react';
import { ImageOff, Scissors, Sparkles, ZoomIn } from 'lucide-react';
import { useTailor } from '../../context/TailorContext';
import { toBengaliNumerals } from '../../utils/currency';
import { resolveOrderCustomDesign } from '../../utils/orderCustomDesign';
import { CustomizationOptionArt } from '../CustomizationArt';
import { PickupPhotoLightboxState } from '../staff/PickupManifestBlock';

interface OrderCustomDesignSectionProps {
  order: any;
  onOpenPhoto?: (state: PickupPhotoLightboxState) => void;
  showFabricPhotos?: boolean;
}

export const OrderCustomDesignSection: React.FC<OrderCustomDesignSectionProps> = ({
  order,
  onOpenPhoto,
  showFabricPhotos = true,
}) => {
  const { lang, t, garments } = useTailor();
  const isBn = lang === 'bn';
  const [brokenUrls, setBrokenUrls] = useState<Record<string, boolean>>({});

  const summary = useMemo(
    () => resolveOrderCustomDesign(order, garments, lang),
    [order, garments, lang]
  );

  const orderNumber = String(order?.orderNumber || order?.id || '');
  const hasAnything =
    summary.designOptions.length > 0 ||
    summary.stitchingSpecItems.length > 0 ||
    Boolean(summary.monogram) ||
    Boolean(summary.specialInstructions) ||
    (showFabricPhotos && summary.ownFabricPhotos.length > 0);

  if (!hasAnything) return null;

  const partCountDisplay = isBn
    ? toBengaliNumerals(String(summary.designOptions.length))
    : String(summary.designOptions.length);

  return (
    <div className="p-3.5 bg-[#F6F4EF] rounded-xl border border-[#DCE0E6] space-y-3 text-xs">
      {/* Section Header — Unboxed metadata discipline */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 min-w-0">
          <Scissors className="w-3.5 h-3.5 text-[#1E293B] shrink-0" />
          <h4 className="font-bold text-[#0F172A] truncate">
            {t("Customer's Chosen Custom Design", 'গ্রাহকের নির্বাচিত কাস্টম ডিজাইন')}
          </h4>
        </div>
        {summary.designOptions.length > 0 && (
          <span className="font-mono tabular-nums text-[11px] font-semibold text-[#475569] shrink-0">
            {partCountDisplay} {summary.designOptions.length === 1 ? t('part', 'অংশ') : t('parts', 'অংশ')}
          </span>
        )}
      </div>

      {/* Visual Design Option Cards (Collar, Cuff, Sleeve, Neckline, Pocket, etc.) */}
      {summary.designOptions.length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          {summary.designOptions.map((opt) => {
            const canZoomCustomImage = Boolean(opt.customImage && onOpenPhoto);
            return (
              <div
                key={`${opt.groupId}-${opt.optionId}`}
                className="bg-[#FCFBF8] border border-[#DCE0E6] rounded-lg p-2 flex items-center gap-2.5 min-w-0"
              >
                {canZoomCustomImage ? (
                  <button
                    type="button"
                    onClick={() =>
                      onOpenPhoto?.({
                        orderNumber,
                        photos: [
                          {
                            src: opt.customImage!,
                            label: `${opt.groupLabel}: ${opt.optionLabel}`,
                            category: 'fabric',
                          },
                        ],
                        index: 0,
                      })
                    }
                    aria-label={`${t('Zoom design', 'ডিজাইন বড় করে দেখুন')}: ${opt.optionLabel}`}
                    className="group relative w-14 h-12 rounded-md overflow-hidden border border-[#C5CBD4] bg-[#F8FAFC] shrink-0 cursor-pointer focus:outline-none focus:ring-2 focus:ring-[#1E293B]"
                  >
                    <CustomizationOptionArt
                      optionId={opt.optionId}
                      groupId={opt.groupId}
                      labelEn={opt.optionLabelEn}
                      customImage={opt.customImage}
                      imageFit="cover"
                      isSelected
                      className="w-full h-full"
                    />
                    <span
                      aria-hidden="true"
                      className="absolute bottom-0.5 right-0.5 w-4 h-4 rounded bg-[#0F172A]/75 text-[#FCFBF8] flex items-center justify-center"
                    >
                      <ZoomIn className="w-2.5 h-2.5" />
                    </span>
                  </button>
                ) : (
                  <div className="w-14 h-12 rounded-md overflow-hidden border border-[#DCE0E6] bg-[#F8FAFC] shrink-0">
                    <CustomizationOptionArt
                      optionId={opt.optionId}
                      groupId={opt.groupId}
                      labelEn={opt.optionLabelEn}
                      customImage={opt.customImage}
                      imageFit="cover"
                      isSelected
                      className="w-full h-full"
                    />
                  </div>
                )}

                <div className="min-w-0 flex-1">
                  <span className="text-[11px] font-medium text-[#64748B] block truncate">
                    {opt.groupLabel}
                  </span>
                  <span className="text-xs font-bold text-[#0F172A] block leading-snug line-clamp-2">
                    {opt.optionLabel}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Stitching, Fit, Button, Thread, Lining & Monogram Specs */}
      {(summary.stitchingSpecItems.length > 0 || summary.monogram) && (
        <div
          className={`space-y-2 ${
            summary.designOptions.length > 0 ? 'pt-2.5 border-t border-[#DCE0E6]' : ''
          }`}
        >
          <span className="text-[11px] font-semibold text-[#475569] block">
            {t('Fit, Stitching & Finishing Specs', 'ফিটিং, সেলাই ও ফিনিশিং বিবরণ')}
          </span>

          {summary.stitchingSpecItems.length > 0 && (
            <div className="grid grid-cols-2 gap-1.5 text-[11px]">
              {summary.stitchingSpecItems.map((spec) => (
                <div
                  key={spec.key}
                  className="bg-[#FCFBF8] px-2.5 py-1.5 rounded-lg border border-[#DCE0E6] min-w-0"
                >
                  <span className="text-[#64748B] block truncate">{spec.label}</span>
                  <span className="font-semibold text-[#0F172A] block truncate">{spec.value}</span>
                </div>
              ))}
            </div>
          )}

          {summary.monogram && (
            <div className="bg-[#FCFBF8] px-2.5 py-2 rounded-lg border border-[#DCE0E6] flex items-start gap-2">
              <Sparkles className="w-3.5 h-3.5 text-[#1E293B] shrink-0 mt-0.5" />
              <div className="min-w-0 text-[11px] leading-relaxed">
                <span className="font-semibold text-[#0F172A]">
                  {t('Monogram:', 'মনোগ্রাম:')}
                </span>{' '}
                <span className="font-mono font-bold text-[#0F172A]">
                  &ldquo;{summary.monogram.text}&rdquo;
                </span>
                {[
                  summary.monogram.placementLabel,
                  summary.monogram.fontLabel,
                  summary.monogram.color,
                ]
                  .filter(Boolean)
                  .map((detail, idx) => (
                    <React.Fragment key={idx}>
                      <span className="text-[#94A3B8] mx-1.5" aria-hidden="true">·</span>
                      <span className="text-[#334155]">{detail}</span>
                    </React.Fragment>
                  ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Customer Special Design / Tailoring Note */}
      {summary.specialInstructions && (
        <div
          className={`text-xs text-[#334155] leading-relaxed ${
            summary.designOptions.length > 0 || summary.stitchingSpecItems.length > 0 || summary.monogram
              ? 'pt-2 border-t border-[#DCE0E6]'
              : ''
          }`}
        >
          <strong className="text-[#0F172A]">{t('Customer Design Note:', 'গ্রাহকের ডিজাইন নোট:')}</strong>{' '}
          {summary.specialInstructions}
        </div>
      )}

      {/* Customer Uploaded Own-Fabric Photos with Tap-to-Zoom */}
      {showFabricPhotos && summary.ownFabricPhotos.length > 0 && (
        <div
          className={`space-y-1.5 ${
            summary.designOptions.length > 0 ||
            summary.stitchingSpecItems.length > 0 ||
            summary.monogram ||
            summary.specialInstructions
              ? 'pt-2.5 border-t border-[#DCE0E6]'
              : ''
          }`}
        >
          <p className="text-[11px] font-semibold text-[#475569]">
            {t('Customer Own-Fabric Photos', 'গ্রাহকের নিজস্ব কাপড়ের ছবি')}{' '}
            <span className="font-mono tabular-nums">
              ({isBn ? toBengaliNumerals(String(summary.ownFabricPhotos.length)) : summary.ownFabricPhotos.length})
            </span>
          </p>
          <div className="flex items-center flex-wrap gap-2">
            {summary.ownFabricPhotos.map((photo, idx) => {
              const isBroken = Boolean(brokenUrls[photo.src]);
              return (
                <button
                  key={`${photo.src}-${idx}`}
                  type="button"
                  onClick={() =>
                    onOpenPhoto?.({
                      orderNumber,
                      photos: summary.ownFabricPhotos,
                      index: idx,
                    })
                  }
                  aria-label={`${t('View fabric photo', 'কাপড়ের ছবি দেখুন')}: ${photo.label}`}
                  className="group relative w-14 h-14 rounded-lg overflow-hidden border border-[#C5CBD4] bg-[#FCFBF8] shrink-0 cursor-pointer focus:outline-none focus:ring-2 focus:ring-[#1E293B]"
                >
                  {isBroken ? (
                    <div className="w-full h-full flex flex-col items-center justify-center gap-0.5 text-[#64748B] bg-[#EFECE6] px-1">
                      <ImageOff className="w-4 h-4" />
                      <span className="text-[9px] leading-none">{t('Image', 'ছবি')}</span>
                    </div>
                  ) : (
                    <>
                      <img
                        src={photo.src}
                        alt={photo.label}
                        referrerPolicy="no-referrer"
                        loading="lazy"
                        onError={() => setBrokenUrls((prev) => ({ ...prev, [photo.src]: true }))}
                        className="w-full h-full object-cover transition-transform duration-150 group-hover:scale-105"
                      />
                      <span
                        aria-hidden="true"
                        className="absolute bottom-1 right-1 w-4 h-4 rounded bg-[#0F172A]/75 text-[#FCFBF8] flex items-center justify-center"
                      >
                        <ZoomIn className="w-2.5 h-2.5" />
                      </span>
                    </>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
