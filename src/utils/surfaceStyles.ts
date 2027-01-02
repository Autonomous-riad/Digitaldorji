import React from 'react';
import {
  CardRadiusPreset,
  createSurfaceBackground,
  DEFAULT_HOMEPAGE_CONFIG,
  FontChoice,
  HomepageCustomizationConfig,
  SurfaceBackgroundConfig,
} from '../data/defaultHomepageConfig';

export function hexToRgba(hex: string, alpha: number): string {
  const clean = (hex || '#0F172A').replace('#', '').trim();
  const clamped = Math.max(0, Math.min(1, alpha));
  if (clean.length === 3) {
    const r = parseInt(clean[0] + clean[0], 16);
    const g = parseInt(clean[1] + clean[1], 16);
    const b = parseInt(clean[2] + clean[2], 16);
    if (!Number.isNaN(r) && !Number.isNaN(g) && !Number.isNaN(b)) {
      return `rgba(${r}, ${g}, ${b}, ${clamped})`;
    }
  }
  if (clean.length === 6) {
    const r = parseInt(clean.slice(0, 2), 16);
    const g = parseInt(clean.slice(2, 4), 16);
    const b = parseInt(clean.slice(4, 6), 16);
    if (!Number.isNaN(r) && !Number.isNaN(g) && !Number.isNaN(b)) {
      return `rgba(${r}, ${g}, ${b}, ${clamped})`;
    }
  }
  return `rgba(15, 23, 42, ${clamped})`;
}

export function isDarkColor(hex: string): boolean {
  const clean = (hex || '').replace('#', '').trim();
  if (clean.length !== 3 && clean.length !== 6) return false;
  const full =
    clean.length === 3
      ? clean[0] + clean[0] + clean[1] + clean[1] + clean[2] + clean[2]
      : clean;
  const r = parseInt(full.slice(0, 2), 16);
  const g = parseInt(full.slice(2, 4), 16);
  const b = parseInt(full.slice(4, 6), 16);
  if (Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b)) return false;
  // Relative luminance heuristic
  const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return lum < 0.52;
}

export function getSuggestedContrastPalette(surface?: Partial<SurfaceBackgroundConfig>): {
  textColor: string;
  mutedTextColor: string;
  borderColor: string;
} {
  let darkSurface = false;
  if (surface?.mode === 'gradient') {
    darkSurface = isDarkColor(surface.gradientFrom || '#1E2530');
  } else if (surface?.mode === 'image' && surface.imageUrl) {
    darkSurface =
      (surface.overlayOpacity ?? 50) >= 35
        ? isDarkColor(surface.overlayColor || '#0F172A')
        : true;
  } else {
    darkSurface = isDarkColor(surface?.solidColor || '#FCFBF8');
  }

  if (darkSurface) {
    return {
      textColor: '#FCFBF8',
      mutedTextColor: '#CBD5E1',
      borderColor: 'rgba(226, 232, 240, 0.25)',
    };
  }

  return {
    textColor: '#0F172A',
    mutedTextColor: '#334155',
    borderColor: '#C5CBD4',
  };
}

export function resolveSurfaceStyle(
  surface?: Partial<SurfaceBackgroundConfig> | null,
  fallbackSolid?: string
): React.CSSProperties {
  if (!surface) {
    return fallbackSolid ? { backgroundColor: fallbackSolid } : {};
  }

  const mode = surface.mode || 'solid';
  const style: React.CSSProperties = {};

  if (mode === 'image' && surface.imageUrl) {
    const opacity = Math.max(0, Math.min(95, surface.overlayOpacity ?? 55)) / 100;
    const scrim = hexToRgba(surface.overlayColor || '#0F172A', opacity);
    style.backgroundColor = surface.solidColor || fallbackSolid || '#1E2530';
    style.backgroundImage = `linear-gradient(${scrim}, ${scrim}), url(${surface.imageUrl})`;
    style.backgroundSize = surface.imageSize === 'contain' ? 'contain' : 'cover';
    style.backgroundPosition =
      surface.imagePosition === 'top'
        ? 'center top'
        : surface.imagePosition === 'bottom'
        ? 'center bottom'
        : 'center center';
    style.backgroundRepeat = 'no-repeat';
  } else if (mode === 'gradient') {
    const from = surface.gradientFrom || '#1E2530';
    const via = surface.gradientVia?.trim();
    const to = surface.gradientTo || '#354662';
    const stops = via ? `${from}, ${via}, ${to}` : `${from}, ${to}`;
    const dir = surface.gradientDirection || 'to right';
    style.backgroundImage =
      dir === 'radial'
        ? `radial-gradient(circle at top left, ${stops})`
        : `linear-gradient(${dir}, ${stops})`;
  } else {
    const color = surface.solidColor || fallbackSolid || '#FCFBF8';
    style.backgroundColor = color;
    style.backgroundImage = 'none';
  }

  if (surface.backdropBlur) {
    style.backdropFilter = 'blur(12px)';
    style.WebkitBackdropFilter = 'blur(12px)';
  }

  return style;
}

export function resolveCardRadiusClass(preset?: CardRadiusPreset): string {
  switch (preset) {
    case 'sharp':
      return 'rounded-md';
    case 'md':
      return 'rounded-xl';
    case 'xl':
      return 'rounded-3xl';
    case 'lg':
    default:
      return 'rounded-2xl';
  }
}

export function resolveFontFamilyCss(font?: FontChoice, lang?: 'en' | 'bn'): string {
  if (lang === 'bn') {
    switch (font) {
      case 'Hind Siliguri':
        return `'Hind Siliguri', 'Noto Sans Bengali', 'Plus Jakarta Sans', sans-serif`;
      case 'Noto Sans Bengali':
        return `'Noto Sans Bengali', 'Plus Jakarta Sans', sans-serif`;
      case 'Playfair Display':
        return `'Noto Sans Bengali', 'Playfair Display', 'Hind Siliguri', Georgia, serif`;
      case 'Cormorant Garamond':
        return `'Noto Sans Bengali', 'Cormorant Garamond', 'Hind Siliguri', Georgia, serif`;
      case 'Outfit':
        return `'Noto Sans Bengali', 'Outfit', 'Hind Siliguri', sans-serif`;
      case 'DM Sans':
        return `'Noto Sans Bengali', 'DM Sans', 'Hind Siliguri', sans-serif`;
      case 'Cinzel':
        return `'Noto Sans Bengali', 'Cinzel', 'Hind Siliguri', Georgia, serif`;
      case 'Plus Jakarta Sans':
      default:
        return `'Noto Sans Bengali', 'Plus Jakarta Sans', 'Hind Siliguri', sans-serif`;
    }
  }

  switch (font) {
    case 'Noto Sans Bengali':
      return `'Noto Sans Bengali', 'Plus Jakarta Sans', sans-serif`;
    case 'Playfair Display':
      return `'Playfair Display', 'Noto Sans Bengali', 'Hind Siliguri', Georgia, serif`;
    case 'Cormorant Garamond':
      return `'Cormorant Garamond', 'Noto Sans Bengali', 'Hind Siliguri', Georgia, serif`;
    case 'Outfit':
      return `'Outfit', 'Noto Sans Bengali', 'Hind Siliguri', sans-serif`;
    case 'DM Sans':
      return `'DM Sans', 'Noto Sans Bengali', 'Hind Siliguri', sans-serif`;
    case 'Cinzel':
      return `'Cinzel', 'Noto Sans Bengali', 'Hind Siliguri', Georgia, serif`;
    case 'Hind Siliguri':
      return `'Hind Siliguri', 'Noto Sans Bengali', 'Plus Jakarta Sans', sans-serif`;
    case 'Plus Jakarta Sans':
    default:
      return `'Plus Jakarta Sans', 'Noto Sans Bengali', 'Hind Siliguri', sans-serif`;
  }
}

export interface HomepageThemePreset {
  id: string;
  name: string;
  subtitle: string;
  swatches: [string, string, string];
  apply: (current: HomepageCustomizationConfig) => HomepageCustomizationConfig;
}

export const HOMEPAGE_THEME_PRESETS: HomepageThemePreset[] = [
  {
    id: 'alabaster_classic',
    name: 'Alabaster & Obsidian',
    subtitle: 'Crisp warm cream canvas with deep slate ink',
    swatches: ['#F4F1EA', '#2C3A52', '#FCFBF8'],
    apply: (current) => {
      const def = JSON.parse(JSON.stringify(DEFAULT_HOMEPAGE_CONFIG)) as HomepageCustomizationConfig;
      return {
        ...current,
        pageTheme: {
          ...current.pageTheme,
          ...def.pageTheme,
        },
        header: {
          ...current.header,
          bgColor: '#FCFBF8',
          surfaceBackground: createSurfaceBackground({ mode: 'solid', solidColor: '#FCFBF8', backdropBlur: true }),
          textColor: '#1E2530',
          mutedTextColor: '#434C5E',
          borderColor: '#DCE0E6',
          navPillBarBgColor: '#EFECE6',
          activeTabBgColor: '#2C3A52',
          activeTabTextColor: '#FCFBF8',
        },
        hero: {
          ...current.hero,
          bgType: 'gradient',
          bgGradientFrom: '#1E2530',
          bgGradientVia: '#2C3A52',
          bgGradientTo: '#354662',
          surfaceBackground: createSurfaceBackground({
            mode: 'gradient',
            gradientFrom: '#1E2530',
            gradientVia: '#2C3A52',
            gradientTo: '#354662',
            gradientDirection: 'to right',
          }),
          textColor: '#FCFBF8',
          mutedTextColor: '#E8ECF2',
          borderColor: '#9BA3B0',
          shopCard: {
            ...current.hero.shopCard,
            bgColor: '#FCFBF8',
            surfaceBackground: createSurfaceBackground({ mode: 'solid', solidColor: '#FCFBF8' }),
            textColor: '#0F172A',
            mutedTextColor: '#334155',
            borderColor: '#C5CBD4',
          },
        },
        processCoverage: {
          ...current.processCoverage,
          processCardBgColor: '#FCFBF8',
          processSurface: createSurfaceBackground({ mode: 'solid', solidColor: '#FCFBF8' }),
          processTextColor: '#0F172A',
          processMutedTextColor: '#334155',
          processBorderColor: '#C5CBD4',
          coverageCardBgColor: '#FCFBF8',
          coverageSurface: createSurfaceBackground({ mode: 'solid', solidColor: '#FCFBF8' }),
          coverageTextColor: '#0F172A',
          coverageMutedTextColor: '#334155',
          coverageBorderColor: '#C5CBD4',
        },
        footer: {
          ...current.footer,
          bgColor: '#EFECE6',
          surfaceBackground: createSurfaceBackground({ mode: 'solid', solidColor: '#EFECE6' }),
          textColor: '#1E2530',
          mutedTextColor: '#434C5E',
          borderColor: '#DCE0E6',
        },
      };
    },
  },
  {
    id: 'midnight_silk',
    name: 'Midnight Silk Atelier',
    subtitle: 'Editorial charcoal & warm ivory luxury aesthetic',
    swatches: ['#0F172A', '#D97706', '#1E293B'],
    apply: (current) => ({
      ...current,
      pageTheme: {
        ...current.pageTheme,
        pageBgColor: '#0F172A',
        surfaceBackground: createSurfaceBackground({
          mode: 'gradient',
          gradientFrom: '#0F172A',
          gradientVia: '#111827',
          gradientTo: '#1E293B',
          gradientDirection: 'to bottom',
        }),
        primaryAccentColor: '#D97706',
        cardBgColor: '#1E293B',
        primaryTextColor: '#F8FAFC',
        mutedTextColor: '#CBD5E1',
        borderColor: 'rgba(148,163,184,0.28)',
        headingFont: 'Playfair Display',
        bodyFont: 'DM Sans',
      },
      header: {
        ...current.header,
        bgColor: '#0B1120',
        surfaceBackground: createSurfaceBackground({
          mode: 'gradient',
          gradientFrom: '#0B1120',
          gradientVia: '#0F172A',
          gradientTo: '#1E293B',
          gradientDirection: 'to right',
          backdropBlur: true,
        }),
        textColor: '#F8FAFC',
        mutedTextColor: '#CBD5E1',
        borderColor: 'rgba(148,163,184,0.24)',
        navPillBarBgColor: 'rgba(30,41,59,0.85)',
        activeTabBgColor: '#D97706',
        activeTabTextColor: '#0F172A',
      },
      hero: {
        ...current.hero,
        bgType: 'gradient',
        bgGradientFrom: '#111827',
        bgGradientVia: '#1E293B',
        bgGradientTo: '#312E81',
        surfaceBackground: createSurfaceBackground({
          mode: 'gradient',
          gradientFrom: '#111827',
          gradientVia: '#1E293B',
          gradientTo: '#334155',
          gradientDirection: '135deg',
        }),
        textColor: '#F8FAFC',
        mutedTextColor: '#E2E8F0',
        borderColor: 'rgba(217,119,6,0.35)',
        shopCard: {
          ...current.hero.shopCard,
          bgColor: '#0F172A',
          surfaceBackground: createSurfaceBackground({
            mode: 'gradient',
            gradientFrom: '#0F172A',
            gradientTo: '#1E293B',
            gradientDirection: 'to bottom',
          }),
          textColor: '#F8FAFC',
          mutedTextColor: '#CBD5E1',
          borderColor: 'rgba(148,163,184,0.3)',
        },
      },
      processCoverage: {
        ...current.processCoverage,
        processCardBgColor: '#1E293B',
        processSurface: createSurfaceBackground({ mode: 'solid', solidColor: '#1E293B' }),
        processTextColor: '#F8FAFC',
        processMutedTextColor: '#CBD5E1',
        processBorderColor: 'rgba(148,163,184,0.28)',
        coverageCardBgColor: '#1E293B',
        coverageSurface: createSurfaceBackground({ mode: 'solid', solidColor: '#1E293B' }),
        coverageTextColor: '#F8FAFC',
        coverageMutedTextColor: '#CBD5E1',
        coverageBorderColor: 'rgba(148,163,184,0.28)',
      },
      footer: {
        ...current.footer,
        bgColor: '#090D16',
        surfaceBackground: createSurfaceBackground({
          mode: 'gradient',
          gradientFrom: '#090D16',
          gradientTo: '#111827',
          gradientDirection: 'to right',
        }),
        textColor: '#F8FAFC',
        mutedTextColor: '#CBD5E1',
        borderColor: 'rgba(148,163,184,0.22)',
      },
    }),
  },
  {
    id: 'linen_emerald',
    name: 'Warm Linen & Forest',
    subtitle: 'Botanical tailoring palette with rich emerald cards',
    swatches: ['#F6F4EF', '#065F46', '#ECFDF5'],
    apply: (current) => ({
      ...current,
      pageTheme: {
        ...current.pageTheme,
        pageBgColor: '#F5F3EE',
        surfaceBackground: createSurfaceBackground({ mode: 'solid', solidColor: '#F5F3EE' }),
        primaryAccentColor: '#065F46',
        cardBgColor: '#FFFFFF',
        primaryTextColor: '#0F172A',
        mutedTextColor: '#334155',
        borderColor: '#CBD5E1',
        headingFont: 'Cormorant Garamond',
        bodyFont: 'Plus Jakarta Sans',
      },
      header: {
        ...current.header,
        bgColor: '#FFFFFF',
        surfaceBackground: createSurfaceBackground({ mode: 'solid', solidColor: '#FFFFFF', backdropBlur: true }),
        textColor: '#064E3B',
        mutedTextColor: '#334155',
        borderColor: '#D1FAE5',
        navPillBarBgColor: '#ECFDF5',
        activeTabBgColor: '#065F46',
        activeTabTextColor: '#FFFFFF',
      },
      hero: {
        ...current.hero,
        bgType: 'gradient',
        bgGradientFrom: '#022C22',
        bgGradientVia: '#064E3B',
        bgGradientTo: '#065F46',
        surfaceBackground: createSurfaceBackground({
          mode: 'gradient',
          gradientFrom: '#022C22',
          gradientVia: '#064E3B',
          gradientTo: '#065F46',
          gradientDirection: '135deg',
        }),
        textColor: '#ECFDF5',
        mutedTextColor: '#D1FAE5',
        borderColor: '#047857',
        shopCard: {
          ...current.hero.shopCard,
          bgColor: '#FFFFFF',
          surfaceBackground: createSurfaceBackground({ mode: 'solid', solidColor: '#FFFFFF' }),
          textColor: '#0F172A',
          mutedTextColor: '#334155',
          borderColor: '#A7F3D0',
        },
      },
      processCoverage: {
        ...current.processCoverage,
        processCardBgColor: '#FFFFFF',
        processSurface: createSurfaceBackground({ mode: 'solid', solidColor: '#FFFFFF' }),
        processTextColor: '#064E3B',
        processMutedTextColor: '#334155',
        processBorderColor: '#A7F3D0',
        coverageCardBgColor: '#ECFDF5',
        coverageSurface: createSurfaceBackground({
          mode: 'gradient',
          gradientFrom: '#ECFDF5',
          gradientTo: '#FFFFFF',
          gradientDirection: 'to bottom',
        }),
        coverageTextColor: '#064E3B',
        coverageMutedTextColor: '#334155',
        coverageBorderColor: '#A7F3D0',
      },
      footer: {
        ...current.footer,
        bgColor: '#022C22',
        surfaceBackground: createSurfaceBackground({
          mode: 'gradient',
          gradientFrom: '#022C22',
          gradientTo: '#064E3B',
          gradientDirection: 'to right',
        }),
        textColor: '#ECFDF5',
        mutedTextColor: '#A7F3D0',
        borderColor: '#065F46',
      },
    }),
  },
  {
    id: 'indigo_studio',
    name: 'Royal Indigo & Crisp Chalk',
    subtitle: 'Modern architectural studio look with clean Outfit type',
    swatches: ['#F8FAFC', '#1E1B4B', '#EEF2FF'],
    apply: (current) => ({
      ...current,
      pageTheme: {
        ...current.pageTheme,
        pageBgColor: '#F8FAFC',
        surfaceBackground: createSurfaceBackground({ mode: 'solid', solidColor: '#F8FAFC' }),
        primaryAccentColor: '#312E81',
        cardBgColor: '#FFFFFF',
        primaryTextColor: '#0F172A',
        mutedTextColor: '#475569',
        borderColor: '#E2E8F0',
        headingFont: 'Outfit',
        bodyFont: 'DM Sans',
      },
      header: {
        ...current.header,
        bgColor: '#1E1B4B',
        surfaceBackground: createSurfaceBackground({
          mode: 'gradient',
          gradientFrom: '#1E1B4B',
          gradientTo: '#312E81',
          gradientDirection: 'to right',
        }),
        textColor: '#FFFFFF',
        mutedTextColor: '#C7D2FE',
        borderColor: '#3730A3',
        navPillBarBgColor: 'rgba(255,255,255,0.1)',
        activeTabBgColor: '#FFFFFF',
        activeTabTextColor: '#1E1B4B',
      },
      hero: {
        ...current.hero,
        bgType: 'gradient',
        bgGradientFrom: '#1E1B4B',
        bgGradientVia: '#312E81',
        bgGradientTo: '#4338CA',
        surfaceBackground: createSurfaceBackground({
          mode: 'gradient',
          gradientFrom: '#1E1B4B',
          gradientVia: '#312E81',
          gradientTo: '#4338CA',
          gradientDirection: '135deg',
        }),
        textColor: '#FFFFFF',
        mutedTextColor: '#E0E7FF',
        borderColor: '#4F46E5',
        shopCard: {
          ...current.hero.shopCard,
          bgColor: '#FFFFFF',
          surfaceBackground: createSurfaceBackground({ mode: 'solid', solidColor: '#FFFFFF' }),
          textColor: '#0F172A',
          mutedTextColor: '#334155',
          borderColor: '#C7D2FE',
        },
      },
      processCoverage: {
        ...current.processCoverage,
        processCardBgColor: '#FFFFFF',
        processSurface: createSurfaceBackground({ mode: 'solid', solidColor: '#FFFFFF' }),
        processTextColor: '#0F172A',
        processMutedTextColor: '#475569',
        processBorderColor: '#E2E8F0',
        coverageCardBgColor: '#EEF2FF',
        coverageSurface: createSurfaceBackground({ mode: 'solid', solidColor: '#EEF2FF' }),
        coverageTextColor: '#1E1B4B',
        coverageMutedTextColor: '#3730A3',
        coverageBorderColor: '#C7D2FE',
      },
      footer: {
        ...current.footer,
        bgColor: '#1E1B4B',
        surfaceBackground: createSurfaceBackground({
          mode: 'gradient',
          gradientFrom: '#1E1B4B',
          gradientTo: '#0F172A',
          gradientDirection: 'to bottom',
        }),
        textColor: '#F8FAFC',
        mutedTextColor: '#C7D2FE',
        borderColor: '#312E81',
      },
    }),
  },
];
