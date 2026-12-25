import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CardRadiusPreset,
  NavTargetType,
  PromoBannerSlideConfig,
  PromoSliderConfig,
} from '../../data/defaultHomepageConfig';
import { useTailor } from '../../context/TailorContext';
import { resolveCardRadiusClass } from '../../utils/surfaceStyles';
import { ArrowRight, ChevronLeft, ChevronRight } from 'lucide-react';

interface PromoBannerSliderProps {
  config: PromoSliderConfig;
  cardRadius?: CardRadiusPreset;
  headingFontStyle?: React.CSSProperties;
  onNavigateTarget: (targetType: NavTargetType, customUrl?: string) => void;
  previewMode?: boolean;
}

export const PromoBannerSlider: React.FC<PromoBannerSliderProps> = ({
  config,
  cardRadius = 'lg',
  headingFontStyle,
  onNavigateTarget,
  previewMode = false,
}) => {
  const { t } = useTailor();

  const visibleSlides = useMemo(
    () => (Array.isArray(config.slides) ? config.slides.filter((s) => s.visible) : []),
    [config.slides]
  );

  const [activeIndex, setActiveIndex] = useState(0);
  const [isPaused, setIsPaused] = useState(false);
  const [isTabHidden, setIsTabHidden] = useState(false);
  const [prefersReducedMotion, setPrefersReducedMotion] = useState(false);
  const [dragOffsetX, setDragOffsetX] = useState(0);
  const [isSwiping, setIsSwiping] = useState(false);
  const [announcementMode, setAnnouncementMode] = useState<'off' | 'polite'>('off');

  const containerRef = useRef<HTMLDivElement | null>(null);
  const touchStartRef = useRef<{ x: number; y: number; lockedAxis: 'x' | 'y' | null } | null>(null);

  // Keep activeIndex within bounds when slides are edited/removed
  useEffect(() => {
    if (visibleSlides.length === 0) {
      setActiveIndex(0);
    } else if (activeIndex >= visibleSlides.length) {
      setActiveIndex(0);
    }
  }, [visibleSlides.length, activeIndex]);

  // Respect OS prefers-reduced-motion setting
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => setPrefersReducedMotion(mq.matches);
    update();
    if (mq.addEventListener) {
      mq.addEventListener('change', update);
      return () => mq.removeEventListener('change', update);
    }
    mq.addListener(update);
    return () => mq.removeListener(update);
  }, []);

  // Pause auto-slide when browser tab is backgrounded
  useEffect(() => {
    if (typeof document === 'undefined') return;
    const handleVisibility = () => setIsTabHidden(document.hidden);
    handleVisibility();
    document.addEventListener('visibilitychange', handleVisibility);
    return () => document.removeEventListener('visibilitychange', handleVisibility);
  }, []);

  const slideCount = visibleSlides.length;

  const goToSlide = useCallback(
    (index: number, manual = true) => {
      if (slideCount === 0) return;
      if (manual) setAnnouncementMode('polite');
      const normalized = ((index % slideCount) + slideCount) % slideCount;
      setActiveIndex(normalized);
    },
    [slideCount]
  );

  const goNext = useCallback(
    (manual = true) => {
      if (slideCount <= 1) return;
      if (manual) setAnnouncementMode('polite');
      else setAnnouncementMode('off');
      setActiveIndex((prev) => (prev + 1) % slideCount);
    },
    [slideCount]
  );

  const goPrev = useCallback(() => {
    if (slideCount <= 1) return;
    setAnnouncementMode('polite');
    setActiveIndex((prev) => (prev - 1 + slideCount) % slideCount);
  }, [slideCount]);

  // Auto-slide timer (every 2–3 seconds by default, configurable in Admin Studio)
  const intervalMs = Math.round(
    Math.min(8, Math.max(1.5, config.intervalSeconds || 2.5)) * 1000
  );

  useEffect(() => {
    if (
      !config.enabled ||
      !config.autoPlay ||
      slideCount <= 1 ||
      isPaused ||
      isSwiping ||
      isTabHidden ||
      prefersReducedMotion ||
      previewMode
    ) {
      return;
    }
    const timer = window.setInterval(() => {
      goNext(false);
    }, intervalMs);
    return () => window.clearInterval(timer);
  }, [
    config.enabled,
    config.autoPlay,
    slideCount,
    isPaused,
    isSwiping,
    isTabHidden,
    prefersReducedMotion,
    previewMode,
    intervalMs,
    goNext,
  ]);

  if (!config.enabled || slideCount === 0) {
    return null;
  }

  const radiusClass = resolveCardRadiusClass(cardRadius);
  const activeSlide: PromoBannerSlideConfig = visibleSlides[activeIndex] || visibleSlides[0];

  const handleTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if (slideCount <= 1 || e.touches.length !== 1) return;
    const touch = e.touches[0];
    touchStartRef.current = { x: touch.clientX, y: touch.clientY, lockedAxis: null };
    setIsPaused(true);
  };

  const handleTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    if (!touchStartRef.current || e.touches.length !== 1) return;
    const touch = e.touches[0];
    const dx = touch.clientX - touchStartRef.current.x;
    const dy = touch.clientY - touchStartRef.current.y;

    if (!touchStartRef.current.lockedAxis) {
      if (Math.abs(dx) > 10 && Math.abs(dx) > Math.abs(dy)) {
        touchStartRef.current.lockedAxis = 'x';
        setIsSwiping(true);
      } else if (Math.abs(dy) > 10) {
        touchStartRef.current.lockedAxis = 'y';
      }
    }

    if (touchStartRef.current.lockedAxis === 'x') {
      setDragOffsetX(dx);
    }
  };

  const handleTouchEnd = () => {
    if (touchStartRef.current?.lockedAxis === 'x') {
      if (dragOffsetX <= -40) {
        goNext(true);
      } else if (dragOffsetX >= 40) {
        goPrev();
      }
    }
    touchStartRef.current = null;
    setDragOffsetX(0);
    setIsSwiping(false);
    setIsPaused(false);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (slideCount <= 1) return;
    if (e.key === 'ArrowRight') {
      e.preventDefault();
      goNext(true);
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      goPrev();
    }
  };

  const handleBlurCapture = (e: React.FocusEvent<HTMLDivElement>) => {
    if (containerRef.current && !containerRef.current.contains(e.relatedTarget as Node | null)) {
      setIsPaused(false);
    }
  };

  return (
    <section
      ref={containerRef}
      role="region"
      aria-roledescription="carousel"
      aria-label={t('Promotional Banners', 'প্রমোশনাল ব্যানার')}
      tabIndex={0}
      onKeyDown={handleKeyDown}
      onMouseEnter={() => setIsPaused(true)}
      onMouseLeave={() => setIsPaused(false)}
      onFocusCapture={() => setIsPaused(true)}
      onBlurCapture={handleBlurCapture}
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={handleTouchEnd}
      onTouchCancel={handleTouchEnd}
      className={`relative overflow-hidden ${radiusClass} border border-black/10 shadow-xs focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2C3A52] select-none`}
      style={{
        background: `linear-gradient(to right, ${activeSlide.bgFrom}, ${activeSlide.bgTo})`,
        color: activeSlide.textColor,
      }}
    >
      {/* Sliding Track */}
      <div
        aria-live={announcementMode}
        className={`flex will-change-transform ${
          isSwiping || prefersReducedMotion
            ? ''
            : 'transition-transform duration-300 ease-[cubic-bezier(0.16,1,0.3,1)]'
        }`}
        style={{
          transform: `translate3d(calc(-${activeIndex * 100}% + ${dragOffsetX}px), 0, 0)`,
        }}
      >
        {visibleSlides.map((slide, idx) => {
          const badgeText = t(slide.badgeEn, slide.badgeBn).trim();
          const titleText = t(slide.titleEn, slide.titleBn).trim();
          const subtitleText = t(slide.subtitleEn, slide.subtitleBn).trim();
          const ctaText = t(slide.ctaLabelEn, slide.ctaLabelBn).trim();

          return (
            <div
              key={slide.id}
              role="group"
              aria-roledescription="slide"
              aria-label={`${idx + 1} / ${slideCount}: ${titleText}`}
              aria-hidden={idx !== activeIndex}
              className="w-full shrink-0"
              style={{
                background: `linear-gradient(to right, ${slide.bgFrom}, ${slide.bgTo})`,
                color: slide.textColor,
              }}
            >
              <div
                className={`px-3 sm:px-11 lg:px-14 py-2 sm:py-2.5 lg:py-9 lg:min-h-[148px] ${
                  slideCount > 1 && config.showDots ? 'pb-4.5 sm:pb-4.5 lg:pb-10' : ''
                } flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 sm:gap-3 lg:gap-6`}
              >
                {/* Left: Category Tag + Message */}
                <div className="min-w-0 flex-1 space-y-0.5 lg:space-y-2">
                  <div className="flex flex-wrap items-center gap-x-2 lg:gap-x-3 gap-y-0.5 lg:gap-y-1">
                    {badgeText && (
                      <span
                        style={{
                          backgroundColor: slide.badgeBgColor,
                          color: slide.badgeTextColor,
                        }}
                        className="inline-flex items-center px-2 lg:px-3 py-0.5 lg:py-1 rounded-md text-xs lg:text-[13.5px] font-bold tracking-wide whitespace-nowrap shrink-0"
                      >
                        {badgeText}
                      </span>
                    )}
                    <p
                      style={headingFontStyle}
                      className="text-sm sm:text-base lg:text-2xl font-bold leading-snug text-pretty"
                    >
                      {titleText}
                    </p>
                  </div>
                  {subtitleText && (
                    <p className="hidden sm:block text-xs lg:text-base font-medium opacity-90 leading-snug lg:leading-relaxed truncate">
                      {subtitleText}
                    </p>
                  )}
                </div>

                {/* Right: Single-Line Action CTA + Mobile Quick Controls */}
                {(ctaText || (slideCount > 1 && config.showArrows)) && (
                  <div className="flex items-center justify-between sm:justify-end gap-2 shrink-0">
                    {ctaText ? (
                      <button
                        type="button"
                        tabIndex={idx === activeIndex ? 0 : -1}
                        onClick={(e) => {
                          if (previewMode) {
                            e.preventDefault();
                            return;
                          }
                          onNavigateTarget(slide.targetType, slide.customUrl);
                        }}
                        style={{
                          backgroundColor: slide.ctaBgColor,
                          color: slide.ctaTextColor,
                        }}
                        className="min-h-[34px] lg:min-h-[44px] px-3 sm:px-3.5 lg:px-6 py-1 lg:py-2.5 rounded-lg lg:rounded-xl text-xs sm:text-sm lg:text-[15px] font-bold inline-flex items-center justify-center gap-1.5 lg:gap-2 shadow-2xs hover:opacity-95 transition-opacity cursor-pointer whitespace-nowrap shrink-0"
                      >
                        <span>{ctaText}</span>
                        <ArrowRight className="w-3.5 h-3.5 lg:w-4 lg:h-4 shrink-0" />
                      </button>
                    ) : (
                      <span className="sm:hidden" />
                    )}

                    {/* Mobile Prev/Next Quick Controls (subtle, compact) */}
                    {slideCount > 1 && config.showArrows && (
                      <div className="flex sm:hidden items-center gap-1 shrink-0">
                        <button
                          type="button"
                          tabIndex={idx === activeIndex ? 0 : -1}
                          onClick={(e) => {
                            e.stopPropagation();
                            goPrev();
                          }}
                          aria-label={t('Previous banner', 'আগের ব্যানার')}
                          className="w-8 h-8 rounded-lg bg-white/15 hover:bg-white/25 text-current flex items-center justify-center transition-colors cursor-pointer"
                        >
                          <ChevronLeft className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          tabIndex={idx === activeIndex ? 0 : -1}
                          onClick={(e) => {
                            e.stopPropagation();
                            goNext(true);
                          }}
                          aria-label={t('Next banner', 'পরের ব্যানার')}
                          className="w-8 h-8 rounded-lg bg-white/15 hover:bg-white/25 text-current flex items-center justify-center transition-colors cursor-pointer"
                        >
                          <ChevronRight className="w-4 h-4" />
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Desktop Left / Right Navigation Arrows */}
      {slideCount > 1 && config.showArrows && (
        <>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              goPrev();
            }}
            aria-label={t('Previous banner', 'আগের ব্যানার')}
            className="hidden sm:flex absolute left-2 lg:left-3 top-1/2 -translate-y-1/2 z-10 w-7 h-7 lg:w-9 lg:h-9 rounded-lg bg-black/15 hover:bg-black/30 text-current items-center justify-center transition-colors cursor-pointer"
          >
            <ChevronLeft className="w-4 h-4 lg:w-5 lg:h-5" />
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              goNext(true);
            }}
            aria-label={t('Next banner', 'পরের ব্যানার')}
            className="hidden sm:flex absolute right-2 lg:right-3 top-1/2 -translate-y-1/2 z-10 w-7 h-7 lg:w-9 lg:h-9 rounded-lg bg-black/15 hover:bg-black/30 text-current items-center justify-center transition-colors cursor-pointer"
          >
            <ChevronRight className="w-4 h-4 lg:w-5 lg:h-5" />
          </button>
        </>
      )}

      {/* Slide Indicator Dots */}
      {slideCount > 1 && config.showDots && (
        <div
          className="absolute bottom-0.5 lg:bottom-2.5 inset-x-0 z-10 flex items-center justify-center gap-1.5 pointer-events-auto"
          role="tablist"
          aria-label={t('Choose promotional slide', 'প্রমোশনাল স্লাইড নির্বাচন করুন')}
        >
          {visibleSlides.map((slide, idx) => {
            const isActive = idx === activeIndex;
            return (
              <button
                key={slide.id}
                type="button"
                role="tab"
                aria-selected={isActive}
                aria-label={`${t('Slide', 'স্লাইড')} ${idx + 1}: ${t(slide.badgeEn, slide.badgeBn) || t(slide.titleEn, slide.titleBn)}`}
                onClick={(e) => {
                  e.stopPropagation();
                  goToSlide(idx, true);
                }}
                className="p-0.5 flex items-center justify-center cursor-pointer"
              >
                <span
                  className={`block h-1.5 rounded-full transition-all duration-200 ${
                    isActive ? 'w-5 bg-white' : 'w-1.5 bg-white/45 hover:bg-white/75'
                  }`}
                />
              </button>
            );
          })}
        </div>
      )}
    </section>
  );
};
