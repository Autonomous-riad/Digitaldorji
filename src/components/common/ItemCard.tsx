import React from 'react';
import { useTailor } from '../../context/TailorContext';
import { GarmentItem, FabricProduct } from '../../types/tailor';
import { formatBDT, toBengaliNumerals } from '../../utils/currency';
import { OptimizedImage } from './OptimizedImage';
import { Scissors, Eye, ArrowRight } from 'lucide-react';
import { getFabricAvailabilityStatus } from '../../utils/stockAvailability';
import { tr, translateFabricDescriptor } from '../../i18n/translations';

export type ItemCardProps =
  | {
      type: 'garment';
      item: GarmentItem;
      priority?: boolean;
      loading?: 'lazy' | 'eager';
      onAction: (garment: GarmentItem) => void;
    }
  | {
      type: 'fabric';
      item: FabricProduct;
      priority?: boolean;
      loading?: 'lazy' | 'eager';
      onInspect?: (fabric: FabricProduct) => void;
      onAction: (fabric: FabricProduct) => void;
      actionLabel?: string;
      actionDisabled?: boolean;
      matchNote?: string;
      estimatedTotalLabel?: string;
      stockWarningLabel?: string;
      isSelected?: boolean;
    };

export const ItemCard: React.FC<ItemCardProps> = React.memo((props) => {
  const { t, lang } = useTailor();
  const { type, item, priority, loading = 'lazy' } = props;

  const isGarment = type === 'garment';
  const garment = isGarment ? (item as GarmentItem) : null;
  const fabric = !isGarment ? (item as FabricProduct) : null;
  const fabricStock = fabric ? getFabricAvailabilityStatus(fabric.inStock, fabric.stockGaz) : null;
  const fabricOutOfStock = fabricStock?.tier === 'out_of_stock';
  const isSelectedFabric = !isGarment && Boolean(props.isSelected);

  return (
    <div
      className={`chrome-optimize-render bg-cream-50 rounded-xl sm:rounded-2xl border overflow-hidden hover:shadow-lg transition-all duration-300 flex flex-col h-full group active:scale-[0.99] ${
        isSelectedFabric
          ? 'border-[#2C3A52] ring-2 ring-[#2C3A52]/25'
          : 'border-cream-300 hover:border-purple-950'
      }`}
    >
      {/* Fixed aspect ratio 4/3 image container */}
      <div 
        onClick={() => {
          if (!isGarment && fabric && props.onInspect) {
            props.onInspect(fabric);
          } else if (isGarment && garment) {
            props.onAction(garment);
          }
        }}
        className="relative w-full aspect-[4/3] bg-cream-100 overflow-hidden shrink-0 cursor-pointer"
      >
        <OptimizedImage
          src={item.image}
          alt={
            isGarment
              ? `${t(item.nameEn, item.nameBn)} - ${tr(lang, 'card.bespokeTailoringSuffix')}`
              : `${t(item.nameEn, item.nameBn)}${
                  fabric?.colorName
                    ? ` (${t(fabric.colorName, fabric.colorNameBn || fabric.colorName)})`
                    : ''
                } - ${
                  translateFabricDescriptor(fabric?.materialComposition, lang) ||
                  tr(lang, 'card.fabricSwatchSuffix')
                }`
          }
          fallbackSrc={isGarment ? '/images/garments/panjabi-kurta.jpg' : '/images/fabrics/giza-egyptian-cotton.jpg'}
          priority={priority}
          loading={loading}
          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
        />
        {!isGarment && fabric && props.onInspect && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              props.onInspect!(fabric);
            }}
            aria-label={`${t(fabric.nameEn, fabric.nameBn)} ${tr(lang, 'card.inspectFabricSuffix')}`}
            className="sm:hidden absolute top-2 right-2 p-1.5 rounded-lg bg-[#FCFBF8]/95 text-purple-950 border border-cream-300 shadow-xs cursor-pointer"
            title={t('Inspect Fabric Specs', 'কাপড়ের বিস্তারিত দেখুন')}
          >
            <Eye className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      {/* Body: flex-1 column with consistent padding and spacing */}
      <div className="p-2 sm:p-2.5 lg:p-4 flex-1 flex flex-col justify-between space-y-1 sm:space-y-1.5 lg:space-y-3">
        <div className="space-y-1 lg:space-y-2">
          {/* Subheader / SKU / Pattern Tag (Fabrics only) */}
          {!isGarment && fabric && (
            <div className="text-[11px] lg:text-[13px] leading-tight font-mono font-semibold text-[#3B4454] uppercase tracking-wider line-clamp-1">
              <span className="inline-flex items-center gap-1 flex-wrap">
                <span className="hidden sm:inline">{fabric.sku} •</span>
                <span className="normal-case tracking-normal sm:uppercase sm:tracking-wider">
                  {t(fabric.pattern, fabric.patternBn || fabric.pattern)}
                </span>
                {props.matchNote && (
                  <span className="text-[#2C3A52] font-bold normal-case tracking-normal">
                    · {props.matchNote}
                  </span>
                )}
              </span>
            </div>
          )}

          {/* Title Area (active language only) */}
          <div className="flex flex-col justify-start lg:gap-0.5">
            <h3 className="font-bold text-xs sm:text-sm lg:text-[17px] font-serif-title text-purple-950 leading-tight lg:leading-snug line-clamp-2">
              {t(item.nameEn, item.nameBn)}
            </h3>
          </div>

          {/* Description */}
          <p className="text-xs lg:text-[14.5px] text-[#364050] line-clamp-1 lg:line-clamp-2 leading-tight lg:leading-relaxed hidden sm:block">
            {t(item.descriptionEn, item.descriptionBn)}
          </p>

          {/* Specs / Meta Pill Container */}
          {isGarment && garment && (
            <>
              {/* Compact single-line pill on mobile */}
              <div className="sm:hidden flex items-center justify-between px-1.5 py-0.5 rounded-md bg-cream-200/90 border border-cream-300 text-[11px] leading-tight font-semibold text-purple-950 tabular-nums">
                <span className="truncate">
                  {lang === 'bn' ? toBengaliNumerals(garment.recommendedFabricGaz) : garment.recommendedFabricGaz}{' '}
                  {tr(lang, 'unit.gaz')}
                </span>
                <span className="text-cream-400">•</span>
                <span className="shrink-0">
                  {lang === 'bn' ? toBengaliNumerals(garment.standardDays) : garment.standardDays}{' '}
                  {t('Days', 'দিন')}
                </span>
              </div>
              {/* 2-box grid on tablet/desktop */}
              <div className="hidden sm:grid sm:grid-cols-2 sm:gap-1.5 lg:gap-2 text-[11px] lg:text-[13px] leading-tight tabular-nums">
                <div className="flex items-center justify-between px-2 py-1 lg:px-2.5 lg:py-1.5 rounded-md bg-cream-200/90 border border-cream-300">
                  <span className="text-[#3B4454] font-medium truncate">{t('Fabric:', 'কাপড়:')}</span>
                  <span className="font-bold text-purple-950 shrink-0 ml-1">
                    {lang === 'bn' ? toBengaliNumerals(garment.recommendedFabricGaz) : garment.recommendedFabricGaz}{' '}
                    {tr(lang, 'unit.gaz')}
                  </span>
                </div>
                <div className="flex items-center justify-between px-2 py-1 lg:px-2.5 lg:py-1.5 rounded-md bg-cream-200/90 border border-cream-300">
                  <span className="text-[#3B4454] font-medium truncate">{t('Handover:', 'ডেলিভারি:')}</span>
                  <span className="font-bold text-purple-950 shrink-0 ml-1">
                    {lang === 'bn' ? toBengaliNumerals(garment.standardDays) : garment.standardDays}{' '}
                    {t('d', 'দিন')}
                  </span>
                </div>
              </div>
            </>
          )}

          {!isGarment && fabric && fabricStock && (
            <>
              {/* Compact single-line pill on mobile */}
              <div className="sm:hidden flex items-center justify-between gap-1 px-1.5 py-0.5 rounded-md bg-cream-200/90 border border-cream-300 text-[11px] leading-tight min-w-0">
                <span className="font-semibold text-purple-950 truncate min-w-0 flex-1">
                  {translateFabricDescriptor(fabric.materialComposition, lang)}
                </span>
                <span className={`font-bold shrink-0 whitespace-nowrap ${fabricStock.textClass}`}>
                  {t(fabricStock.compactEn, fabricStock.compactBn)}
                </span>
              </div>
              {/* 2-box grid on tablet/desktop */}
              <div className="hidden sm:grid sm:grid-cols-2 sm:gap-1.5 lg:gap-2 text-[11px] lg:text-[13px] leading-tight">
                <div className="flex items-center justify-between px-2 py-1 lg:px-2.5 lg:py-1.5 rounded-md bg-cream-200/90 border border-cream-300">
                  <span className="text-[#3B4454] font-medium truncate">{t('Comp:', 'উপাদান:')}</span>
                  <span className="font-bold text-purple-950 truncate max-w-[125px] ml-1">
                    {translateFabricDescriptor(fabric.materialComposition, lang)}
                  </span>
                </div>
                <div className="flex items-center justify-between px-2 py-1 lg:px-2.5 lg:py-1.5 rounded-md bg-cream-200/90 border border-cream-300">
                  <span className="text-[#3B4454] font-medium truncate">{t('Status:', 'অবস্থা:')}</span>
                  <span className={`font-bold shrink-0 whitespace-nowrap ml-1 ${fabricStock.textClass}`}>
                    {t(fabricStock.labelEn, fabricStock.labelBn)}
                  </span>
                </div>
              </div>
            </>
          )}
        </div>

        {/* Footer: mt-auto ensures bottom alignment of Price & Action button across all cards in a row */}
        <div className="mt-auto pt-1.5 lg:pt-3 border-t border-cream-300 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-1 sm:gap-1.5 lg:gap-2">
          {isGarment && garment && (
            <>
              <div className="flex items-baseline justify-between gap-1 sm:block min-w-0">
                <span className="text-[11px] lg:text-[13px] font-medium text-[#3B4454] block leading-none lg:leading-snug truncate">
                  {t('Stitching', 'সেলাই চার্জ')}
                </span>
                <span className="text-xs sm:text-sm lg:text-[17px] font-extrabold text-purple-950 font-mono tabular-nums leading-tight shrink-0 whitespace-nowrap">
                  {formatBDT(garment.basePrice, { useBanglaNumerals: lang === 'bn' })}
                </span>
              </div>

              <button
                type="button"
                onClick={() => props.onAction(garment)}
                aria-label={`${t(garment.nameEn, garment.nameBn)} ${tr(lang, 'card.startTailoringSuffix')}`}
                className="w-full sm:w-auto px-2.5 lg:px-4 py-1 lg:py-2 lg:min-h-[38px] rounded-lg bg-purple-950 hover:bg-purple-900 active:bg-purple-950 text-cream-50 text-xs lg:text-[14px] leading-tight font-bold transition-all flex items-center justify-center gap-1 lg:gap-1.5 shadow-xs cursor-pointer active:scale-[0.98] transition-transform duration-100 ease-out focus-visible:ring-2 focus-visible:ring-purple-950 whitespace-nowrap"
              >
                <Scissors className="w-3 h-3 lg:w-3.5 lg:h-3.5 text-cream-50 shrink-0" />
                <span>{t('Tailor This', 'সেলাই করুন')}</span>
                <ArrowRight className="w-3 h-3 lg:w-3.5 lg:h-3.5 text-cream-50 hidden sm:inline" />
              </button>
            </>
          )}

          {!isGarment && fabric && (
            <>
              <div className="space-y-0.5 min-w-0">
                <div className="flex items-baseline justify-between gap-1 sm:block min-w-0">
                  <span className="text-[11px] lg:text-[13px] text-purple-950/70 block leading-none lg:leading-snug truncate">
                    {t('Price', 'কাপড়ের মূল্য')}
                  </span>
                  <div className="flex items-baseline gap-0.5 shrink-0 whitespace-nowrap">
                    <span className="text-xs sm:text-sm lg:text-[17px] font-extrabold text-purple-950 font-mono tabular-nums leading-tight">
                      {formatBDT(fabric.pricePerGaz, { useBanglaNumerals: lang === 'bn' })}
                    </span>
                    <span className="text-[11px] lg:text-[13px] text-purple-950/70 font-medium">{t('/Gaz', '/গজ')}</span>
                  </div>
                </div>
                {props.estimatedTotalLabel && (
                  <span className="text-[11px] lg:text-[13px] font-semibold text-[#2C3A52] font-mono tabular-nums block leading-tight truncate">
                    {props.estimatedTotalLabel}
                  </span>
                )}
                {props.stockWarningLabel && (
                  <span className="text-[11px] lg:text-[13px] font-bold text-amber-800 block leading-tight">
                    {props.stockWarningLabel}
                  </span>
                )}
              </div>

              <div className="flex items-center gap-1 lg:gap-1.5 w-full sm:w-auto">
                {props.onInspect && (
                  <button
                    type="button"
                    onClick={() => props.onInspect!(fabric)}
                    aria-label={`${t(fabric.nameEn, fabric.nameBn)} ${t('fabric details', 'কাপড়ের বিবরণ দেখুন')}`}
                    className="hidden sm:flex p-1.5 lg:p-2 lg:min-h-[38px] lg:min-w-[38px] rounded-lg bg-cream-200 hover:bg-cream-300 text-purple-950 transition-colors cursor-pointer focus-visible:ring-2 focus-visible:ring-purple-950 items-center justify-center"
                    title={t('Inspect Fabric Specs', 'কাপড়ের বিস্তারিত দেখুন')}
                  >
                    <Eye className="w-3 h-3 lg:w-4 lg:h-4" />
                  </button>
                )}

                <button
                  type="button"
                  disabled={fabricOutOfStock || Boolean(props.actionDisabled)}
                  onClick={() => props.onAction(fabric)}
                  aria-label={props.actionLabel || `${t(fabric.nameEn, fabric.nameBn)} ${t('Tailor with Fabric', 'কাপড় দিয়ে সেলাই শুরু করুন')}`}
                  className="w-full sm:w-auto px-2.5 lg:px-4 py-1 lg:py-2 lg:min-h-[38px] rounded-lg bg-purple-950 hover:bg-purple-900 active:bg-purple-950 disabled:opacity-45 disabled:cursor-not-allowed text-cream-50 text-xs lg:text-[14px] leading-tight font-bold transition-all flex items-center justify-center gap-1 lg:gap-1.5 shadow-xs cursor-pointer active:scale-[0.98] transition-transform duration-100 ease-out focus-visible:ring-2 focus-visible:ring-purple-950 whitespace-nowrap"
                  title={props.actionLabel || t('Select Garment to Tailor', 'পোশাক বেছে নিয়ে সেলাই করুন')}
                >
                  <Scissors className="w-3 h-3 lg:w-3.5 lg:h-3.5 text-cream-50 shrink-0" />
                  {props.actionLabel ? (
                    <span className="truncate">{props.actionLabel}</span>
                  ) : (
                    <>
                      <span className="sm:hidden">{t('Tailor', 'সেলাই করুন')}</span>
                      <span className="hidden sm:inline">{t('Tailor with Fabric', 'সেলাই করুন')}</span>
                    </>
                  )}
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
});
ItemCard.displayName = 'ItemCard';
