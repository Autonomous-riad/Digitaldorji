import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Check,
  Info,
  RotateCcw,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { CustomizationOptionGuide } from '../data/customizationGuides';
import { CustomizationOptionArt } from './CustomizationArt';
import { ViewportPortal } from './common/ViewportPortal';
import { formatBDT, toBengaliNumerals } from '../utils/currency';

export interface StylePreviewOptionData {
  groupId: string;
  optionId: string;
  customImage?: string;
  priceDelta: number;
  labelEn: string;
  labelBn: string;
  guide?: CustomizationOptionGuide;
}

interface FullScreenStylePreviewModalProps {
  option: StylePreviewOptionData;
  resolvedImage?: string;
  isSelected: boolean;
  lang?: 'en' | 'bn';
  t: (en: string, bn: string) => string;
  onClose: () => void;
  onSelect: () => void;
}

const MIN_SCALE = 1;
const MAX_SCALE = 3.5;
const ZOOM_STEP = 0.5;

export const FullScreenStylePreviewModal: React.FC<FullScreenStylePreviewModalProps> = ({
  option,
  resolvedImage,
  isSelected,
  lang = 'en',
  t,
  onClose,
  onSelect,
}) => {
  const [scale, setScale] = useState<number>(1);
  const [offset, setOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [isInteracting, setIsInteracting] = useState<boolean>(false);
  const [showInfo, setShowInfo] = useState<boolean>(false);

  const stageRef = useRef<HTMLDivElement | null>(null);
  const activePointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const dragStartRef = useRef<{ x: number; y: number; offsetX: number; offsetY: number } | null>(null);
  const pinchStartRef = useRef<{ distance: number; scale: number } | null>(null);
  const lastTapRef = useRef<number>(0);

  const clampScale = (next: number) => Math.min(MAX_SCALE, Math.max(MIN_SCALE, Number(next.toFixed(2))));

  const clampOffset = useCallback((nextX: number, nextY: number, currentScale: number) => {
    if (currentScale <= 1) return { x: 0, y: 0 };
    const rect = stageRef.current?.getBoundingClientRect();
    const maxX = rect ? rect.width * (currentScale - 1) * 0.55 : 320 * (currentScale - 1);
    const maxY = rect ? rect.height * (currentScale - 1) * 0.55 : 240 * (currentScale - 1);
    return {
      x: Math.min(maxX, Math.max(-maxX, nextX)),
      y: Math.min(maxY, Math.max(-maxY, nextY)),
    };
  }, []);

  const applyScale = useCallback(
    (nextScaleRaw: number) => {
      const nextScale = clampScale(nextScaleRaw);
      setScale(nextScale);
      setOffset((prev) => clampOffset(prev.x, prev.y, nextScale));
    },
    [clampOffset]
  );

  const handleResetZoom = useCallback(() => {
    setIsInteracting(false);
    setScale(1);
    setOffset({ x: 0, y: 0 });
  }, []);

  const handleToggleDoubleZoom = useCallback(() => {
    setIsInteracting(false);
    if (scale > 1.1) {
      setScale(1);
      setOffset({ x: 0, y: 0 });
    } else {
      setScale(2.2);
      setOffset({ x: 0, y: 0 });
    }
  }, [scale]);

  // Reset zoom/pan and collapse Info overlay when switching previewed option
  useEffect(() => {
    setScale(1);
    setOffset({ x: 0, y: 0 });
    setIsInteracting(false);
    setShowInfo(false);
  }, [option.groupId, option.optionId]);

  // Keyboard shortcuts: Esc closes Info first then modal, +/- to zoom, 0 to reset
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        if (showInfo) {
          setShowInfo(false);
        } else {
          onClose();
        }
      } else if (e.key === '+' || e.key === '=') {
        e.preventDefault();
        applyScale(scale + ZOOM_STEP);
      } else if (e.key === '-' || e.key === '_') {
        e.preventDefault();
        applyScale(scale - ZOOM_STEP);
      } else if (e.key === '0') {
        e.preventDefault();
        handleResetZoom();
      }
    };
    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [onClose, applyScale, handleResetZoom, scale, showInfo]);

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    if (showInfo) return;
    e.preventDefault();
    const delta = e.deltaY < 0 ? 0.25 : -0.25;
    setIsInteracting(false);
    applyScale(scale + delta);
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (showInfo) return;
    (e.currentTarget as HTMLDivElement).setPointerCapture(e.pointerId);
    activePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (activePointersRef.current.size === 2) {
      const pts = Array.from(activePointersRef.current.values()) as Array<{ x: number; y: number }>;
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      pinchStartRef.current = { distance: Math.max(dist, 1), scale };
      dragStartRef.current = null;
      setIsInteracting(true);
      return;
    }

    // Touch double-tap detection
    if (e.pointerType === 'touch') {
      const now = Date.now();
      if (now - lastTapRef.current < 280) {
        lastTapRef.current = 0;
        handleToggleDoubleZoom();
        return;
      }
      lastTapRef.current = now;
    }

    if (scale > 1) {
      dragStartRef.current = {
        x: e.clientX,
        y: e.clientY,
        offsetX: offset.x,
        offsetY: offset.y,
      };
      setIsInteracting(true);
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!activePointersRef.current.has(e.pointerId)) return;
    activePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (activePointersRef.current.size === 2 && pinchStartRef.current) {
      const pts = Array.from(activePointersRef.current.values()) as Array<{ x: number; y: number }>;
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      const ratio = dist / pinchStartRef.current.distance;
      const nextScale = clampScale(pinchStartRef.current.scale * ratio);
      setScale(nextScale);
      setOffset((prev) => clampOffset(prev.x, prev.y, nextScale));
      return;
    }

    if (dragStartRef.current && scale > 1) {
      const dx = e.clientX - dragStartRef.current.x;
      const dy = e.clientY - dragStartRef.current.y;
      setOffset(clampOffset(dragStartRef.current.offsetX + dx, dragStartRef.current.offsetY + dy, scale));
    }
  };

  const handlePointerUpOrCancel = (e: React.PointerEvent<HTMLDivElement>) => {
    activePointersRef.current.delete(e.pointerId);
    if (activePointersRef.current.size < 2) {
      pinchStartRef.current = null;
    }
    if (activePointersRef.current.size === 0) {
      dragStartRef.current = null;
      setIsInteracting(false);
    }
  };

  const zoomPercent = Math.round(scale * 100);
  const zoomPercentLabel = lang === 'bn' ? `${toBengaliNumerals(zoomPercent)}%` : `${zoomPercent}%`;
  const deltaVal = Number(option.priceDelta || 0);
  const formattedAbsDelta = formatBDT(Math.abs(deltaVal), { useBanglaNumerals: lang === 'bn' });
  const hasCustomImage = Boolean(resolvedImage && resolvedImage.trim());
  const chargeText =
    deltaVal === 0
      ? t('Included (৳0)', 'অন্তর্ভুক্ত (৳০)')
      : deltaVal < 0
      ? `-${formattedAbsDelta}`
      : `+${formattedAbsDelta}`;

  return (
    <ViewportPortal>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={t(option.labelEn, option.labelBn)}
        className="fixed inset-0 z-[70] h-[100dvh] max-h-[100dvh] w-full overflow-hidden flex flex-col bg-[#0F172A]/95 backdrop-blur-xs select-none"
      >
        {/* Single-Row Compact Lightbox Header */}
        <div className="px-3 sm:px-5 pb-2.5 pt-[max(0.625rem,env(safe-area-inset-top))] bg-[#1E2530]/95 border-b border-white/10 flex flex-nowrap items-center justify-between gap-2 shrink-0">
          <div className="min-w-0 flex-1">
            <h3 className="text-sm sm:text-base font-bold font-serif-title text-[#FCFBF8] truncate leading-tight">
              {t(option.labelEn, option.labelBn)}
            </h3>
            <div className="flex items-center gap-1.5 text-[11px] text-[#C5CBD4] truncate mt-0.5">
              {option.guide?.badge && (
                <>
                  <span className="truncate">{option.guide.badge}</span>
                  <span aria-hidden="true">·</span>
                </>
              )}
              <span className="font-mono tabular-nums font-semibold text-[#FCFBF8] shrink-0">
                {chargeText}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setShowInfo((prev) => !prev)}
              aria-expanded={showInfo}
              aria-label={t('Toggle style details', 'স্টাইল তথ্য দেখুন/লুকান')}
              title={showInfo ? t('Hide style info', 'তথ্য লুকান') : t('Show style info', 'তথ্য দেখুন')}
              className={`h-9 px-2.5 rounded-lg border text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                showInfo
                  ? 'bg-[#FCFBF8] text-[#1E2530] border-[#FCFBF8]'
                  : 'bg-[#0F172A]/80 text-[#FCFBF8] border-white/15 hover:bg-white/10'
              }`}
            >
              <Info className="w-4 h-4 shrink-0" />
              <span className="hidden sm:inline">{t('Info', 'তথ্য')}</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              aria-label={t('Close preview', 'প্রিভিউ বন্ধ করুন')}
              className="h-9 w-9 sm:w-auto sm:px-3 rounded-lg bg-white/10 hover:bg-white/20 text-[#FCFBF8] border border-white/15 text-xs font-bold flex items-center justify-center gap-1 transition-colors cursor-pointer whitespace-nowrap"
            >
              <X className="w-4 h-4 shrink-0" />
              <span className="hidden sm:inline">{t('Close', 'বন্ধ')}</span>
            </button>
          </div>
        </div>

        {/* Mobile-Fitted Zoomable & Pannable Stage */}
        <div
          ref={stageRef}
          onWheel={handleWheel}
          onDoubleClick={handleToggleDoubleZoom}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUpOrCancel}
          onPointerCancel={handlePointerUpOrCancel}
          className={`flex-1 min-h-0 relative overflow-hidden flex items-center justify-center px-4 pt-3 pb-16 sm:px-8 sm:pt-5 sm:pb-16 touch-none ${
            scale > 1
              ? isInteracting
                ? 'cursor-grabbing'
                : 'cursor-grab'
              : 'cursor-zoom-in'
          }`}
        >
          <div
            style={{
              transform: `translate3d(${offset.x}px, ${offset.y}px, 0) scale(${scale})`,
              transition: isInteracting ? 'none' : 'transform 180ms cubic-bezier(0.16, 1, 0.3, 1)',
            }}
            className="w-full h-full flex items-center justify-center will-change-transform"
          >
            <div
              className={
                hasCustomImage
                  ? 'w-full max-w-3xl h-full max-h-full rounded-2xl bg-[#F6F4EF] border border-white/15 shadow-2xl p-2.5 sm:p-5 flex items-center justify-center overflow-hidden'
                  : 'w-full max-w-2xl max-h-full aspect-[16/10] rounded-2xl bg-[#F6F4EF] border border-white/15 shadow-2xl p-3 sm:p-6 flex items-center justify-center overflow-hidden'
              }
            >
              <CustomizationOptionArt
                optionId={option.optionId}
                labelEn={option.labelEn}
                customImage={resolvedImage}
                imageFit="contain"
                isSelected={isSelected}
                className="w-full h-full pointer-events-none"
              />
            </div>
          </div>

          {/* Compact Floating Zoom Bar at Stage Bottom */}
          <div
            onPointerDown={(e) => e.stopPropagation()}
            onDoubleClick={(e) => e.stopPropagation()}
            className="absolute bottom-3 left-1/2 -translate-x-1/2 z-10 flex items-center gap-0.5 bg-[#1E2530]/92 backdrop-blur-sm border border-white/15 rounded-xl p-1 shadow-xl"
          >
            <button
              type="button"
              onClick={() => applyScale(scale - ZOOM_STEP)}
              disabled={scale <= MIN_SCALE}
              aria-label={t('Zoom out', 'জুম কমান')}
              title={t('Zoom out (-)', 'জুম কমান')}
              className="w-8 h-8 rounded-lg flex items-center justify-center text-[#FCFBF8] hover:bg-white/10 disabled:opacity-35 transition-colors cursor-pointer disabled:cursor-not-allowed"
            >
              <ZoomOut className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={handleResetZoom}
              title={t('Reset zoom to 100%', '১০০% জুমে ফিরুন')}
              className="px-2 h-8 text-[11px] font-mono tabular-nums font-bold text-[#FCFBF8] hover:bg-white/10 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
            >
              {zoomPercentLabel}
            </button>

            <button
              type="button"
              onClick={() => applyScale(scale + ZOOM_STEP)}
              disabled={scale >= MAX_SCALE}
              aria-label={t('Zoom in', 'জুম বাড়ান')}
              title={t('Zoom in (+)', 'জুম বাড়ান')}
              className="w-8 h-8 rounded-lg flex items-center justify-center text-[#FCFBF8] hover:bg-white/10 disabled:opacity-35 transition-colors cursor-pointer disabled:cursor-not-allowed"
            >
              <ZoomIn className="w-4 h-4" />
            </button>

            {scale > 1 && (
              <button
                type="button"
                onClick={handleResetZoom}
                aria-label={t('Reset zoom', 'রিসেট করুন')}
                title={t('Reset view (0)', 'রিসেট করুন')}
                className="w-8 h-8 rounded-lg flex items-center justify-center text-[#C5CBD4] hover:text-[#FCFBF8] hover:bg-white/10 transition-colors cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {/* Tap-to-Open Style Info Overlay */}
          {showInfo && (
            <div
              onPointerDown={(e) => e.stopPropagation()}
              onDoubleClick={(e) => e.stopPropagation()}
              onClick={() => setShowInfo(false)}
              className="absolute inset-0 z-20 bg-[#0F172A]/45 flex items-end justify-center sm:justify-end p-3 sm:p-5"
            >
              <div
                onClick={(e) => e.stopPropagation()}
                className="w-full max-w-md max-h-[45dvh] overflow-y-auto rounded-2xl bg-[#FCFBF8] text-[#1E2530] border border-[#DCE0E6] shadow-2xl p-3.5 sm:p-4 space-y-2"
              >
                <div className="flex items-center justify-between gap-2 pb-1 border-b border-[#E8ECF2]">
                  <span className="text-xs font-bold uppercase tracking-wider text-[#2C3A52]">
                    {t('Style Details', 'স্টাইলের বিবরণ')}
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowInfo(false)}
                    aria-label={t('Close style details', 'তথ্য বন্ধ করুন')}
                    className="w-7 h-7 rounded-lg bg-[#EFECE6] hover:bg-[#E2DDD4] text-[#1E2530] flex items-center justify-center transition-colors cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>

                <p className="text-xs text-[#1E2530] leading-relaxed">
                  {option.guide
                    ? t(option.guide.simpleExplanation, option.guide.simpleExplanationBn)
                    : t(
                        'Custom atelier styling option crafted by our master tailors to match your selected garment proportions.',
                        'আমাদের মাস্টার টেইলারদের নিখুঁত ফিনিশিংয়ে তৈরি কাস্টম স্টাইল অপশন।'
                      )}
                </p>

                {option.guide?.visualHighlights && option.guide.visualHighlights.length > 0 && (
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 pt-1">
                    {option.guide.visualHighlights.slice(0, 3).map((item, idx) => (
                      <span
                        key={idx}
                        className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[#434C5E]"
                      >
                        <Check className="w-3 h-3 text-[#2C3A52] shrink-0" />
                        <span>{item}</span>
                      </span>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Compact Single-Row Bottom Selection Bar */}
        <div className="bg-[#FCFBF8] text-[#1E2530] border-t border-[#DCE0E6] px-3.5 sm:px-6 pt-2.5 pb-[max(0.625rem,env(safe-area-inset-bottom))] shrink-0">
          <div className="max-w-4xl mx-auto flex items-center justify-between gap-2.5">
            <div className="min-w-0 flex items-center gap-1.5 text-xs">
              <span className="text-[#5C6677] font-medium shrink-0">{t('Charge:', 'চার্জ:')}</span>
              <span className="font-mono tabular-nums font-extrabold text-[#1E2530] whitespace-nowrap">
                {deltaVal === 0
                  ? t('৳0', '৳০')
                  : deltaVal < 0
                  ? `-${formattedAbsDelta}`
                  : `+${formattedAbsDelta}`}
              </span>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={onClose}
                className="min-h-[38px] px-3 py-1.5 rounded-xl bg-[#EFECE6] hover:bg-[#E2DDD4] text-[#1E2530] border border-[#C5CBD4] text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
              >
                {t('Close', 'বন্ধ')}
              </button>
              <button
                type="button"
                onClick={onSelect}
                className={`min-h-[38px] px-3.5 sm:px-5 py-1.5 rounded-xl text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer shadow-xs whitespace-nowrap ${
                  isSelected
                    ? 'bg-emerald-700 hover:bg-emerald-800 text-white'
                    : 'bg-[#2C3A52] hover:bg-[#1F2A3D] text-[#FCFBF8]'
                }`}
              >
                {isSelected && <Check className="w-4 h-4 shrink-0" />}
                <span>
                  {isSelected
                    ? t('Selected', 'নির্বাচিত')
                    : t('Select Style', 'স্টাইল বেছে নিন')}
                </span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </ViewportPortal>
  );
};
