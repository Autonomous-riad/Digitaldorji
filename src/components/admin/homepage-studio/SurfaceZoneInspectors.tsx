import React from 'react';
import {
  createSurfaceBackground,
  CustomIconName,
  HomepageCustomizationConfig,
  NavTargetType,
} from '../../../data/defaultHomepageConfig';
import {
  ColorPickerField,
  ImageUploadControl,
  SurfaceBackgroundEditor,
} from './BuilderControls';
import { reorderList, TARGET_OPTIONS } from './SectionsAndThemeInspectors';
import {
  ArrowDown,
  ArrowUp,
  Eye,
  EyeOff,
  Footprints,
  Layers,
  MapPin,
  Navigation,
  Plus,
  Sparkles,
  Store,
  Trash2,
  Workflow,
} from 'lucide-react';

const ICON_OPTIONS: { value: CustomIconName; label: string }[] = [
  { value: 'home', label: 'Home' },
  { value: 'scissors', label: 'Scissors' },
  { value: 'layers', label: 'Layers' },
  { value: 'shirt', label: 'Shirt' },
  { value: 'package', label: 'Package' },
  { value: 'user', label: 'User' },
  { value: 'sparkles', label: 'Sparkles' },
  { value: 'phone', label: 'Phone' },
  { value: 'map_pin', label: 'Map Pin' },
  { value: 'clock', label: 'Clock' },
  { value: 'shield', label: 'Shield' },
  { value: 'truck', label: 'Truck' },
  { value: 'award', label: 'Award' },
  { value: 'ruler', label: 'Ruler' },
];

export const HeaderInspector: React.FC<{
  config: HomepageCustomizationConfig;
  updateConfig: (fn: (prev: HomepageCustomizationConfig) => HomepageCustomizationConfig) => void;
}> = ({ config, updateConfig }) => {
  const h = config.header;
  const updateHeader = (patch: Partial<HomepageCustomizationConfig['header']>) => {
    updateConfig((prev) => ({
      ...prev,
      header: { ...prev.header, ...patch },
    }));
  };

  return (
    <div className="space-y-4">
      <div>
        <h3 className="text-sm font-extrabold text-slate-950 flex items-center gap-1.5">
          <Navigation className="w-4 h-4 text-indigo-700" />
          <span>Site Header & Navigation Bar</span>
        </h3>
        <p className="text-[11px] text-slate-600 mt-0.5">
          Customize header background, height, navigation link style, logo, and tabs.
        </p>
      </div>

      <SurfaceBackgroundEditor
        title="Header Background & Ink Colors"
        surface={h.surfaceBackground}
        onChange={(nextSurface) =>
          updateHeader({
            surfaceBackground: nextSurface,
            bgColor: nextSurface.solidColor,
          })
        }
        textColor={h.textColor}
        mutedTextColor={h.mutedTextColor || h.textColor}
        borderColor={h.borderColor}
        onColorsChange={(colors) =>
          updateHeader({
            ...(colors.textColor ? { textColor: colors.textColor } : {}),
            ...(colors.mutedTextColor ? { mutedTextColor: colors.mutedTextColor } : {}),
            ...(colors.borderColor ? { borderColor: colors.borderColor } : {}),
          })
        }
      />

      <div className="rounded-xl border border-slate-200 bg-white p-3.5 space-y-3">
        <span className="block text-xs font-extrabold text-slate-900">
          Header Layout, Logo & Sizing
        </span>
        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className="block text-[11px] font-bold text-slate-800 mb-1">
              Brand Wordmark
            </label>
            <input
              type="text"
              value={h.logoTitle}
              onChange={(e) => updateHeader({ logoTitle: e.target.value })}
              className="w-full p-2 bg-slate-50 border border-slate-300 rounded-lg text-xs"
            />
          </div>
          <div>
            <label className="block text-[11px] font-bold text-slate-800 mb-1">
              Header Height
            </label>
            <select
              value={h.heightPreset || 'standard'}
              onChange={(e) =>
                updateHeader({ heightPreset: e.target.value as 'compact' | 'standard' | 'tall' })
              }
              className="w-full p-2 bg-slate-50 border border-slate-300 rounded-lg text-xs"
            >
              <option value="compact">Compact</option>
              <option value="standard">Standard</option>
              <option value="tall">Tall</option>
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-bold text-slate-800 mb-1">
              Nav Link Style
            </label>
            <select
              value={h.linkStyle || 'pill_bar'}
              onChange={(e) =>
                updateHeader({
                  linkStyle: e.target.value as 'pill_bar' | 'clean_text' | 'underline',
                })
              }
              className="w-full p-2 bg-slate-50 border border-slate-300 rounded-lg text-xs"
            >
              <option value="pill_bar">Segmented Pill Bar</option>
              <option value="clean_text">Clean Minimal Text</option>
              <option value="underline">Text + Active Underline</option>
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-bold text-slate-800 mb-1">
              Nav Alignment
            </label>
            <select
              value={h.navAlignment}
              onChange={(e) =>
                updateHeader({ navAlignment: e.target.value as 'left' | 'center' | 'right' })
              }
              className="w-full p-2 bg-slate-50 border border-slate-300 rounded-lg text-xs"
            >
              <option value="left">Left</option>
              <option value="center">Center</option>
              <option value="right">Right</option>
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-bold text-slate-800 mb-1">
              Title Size
            </label>
            <select
              value={h.titleSize}
              onChange={(e) => updateHeader({ titleSize: e.target.value as 'sm' | 'md' | 'lg' })}
              className="w-full p-2 bg-slate-50 border border-slate-300 rounded-lg text-xs"
            >
              <option value="sm">Small</option>
              <option value="md">Medium</option>
              <option value="lg">Large</option>
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-bold text-slate-800 mb-1">
              Logo Icon Size
            </label>
            <select
              value={h.logoSize}
              onChange={(e) => updateHeader({ logoSize: e.target.value as 'sm' | 'md' | 'lg' })}
              className="w-full p-2 bg-slate-50 border border-slate-300 rounded-lg text-xs"
            >
              <option value="sm">Small</option>
              <option value="md">Medium</option>
              <option value="lg">Large</option>
            </select>
          </div>
        </div>

        <ImageUploadControl
          label="Custom Header Logo Image"
          imageUrl={h.logoImageUrl}
          onChange={(url) => updateHeader({ logoImageUrl: url })}
        />

        <div className="grid grid-cols-3 gap-2 pt-1">
          <ColorPickerField
            label="Nav Bar Surface"
            value={h.navPillBarBgColor}
            onChange={(val) => updateHeader({ navPillBarBgColor: val })}
          />
          <ColorPickerField
            label="Active Tab Fill"
            value={h.activeTabBgColor}
            onChange={(val) => updateHeader({ activeTabBgColor: val })}
          />
          <ColorPickerField
            label="Active Tab Text"
            value={h.activeTabTextColor}
            onChange={(val) => updateHeader({ activeTabTextColor: val })}
          />
        </div>

        <div className="flex flex-wrap gap-4 pt-1 text-xs font-semibold text-slate-800">
          <label className="flex items-center gap-1.5 cursor-pointer">
            <input
              type="checkbox"
              checked={h.sticky}
              onChange={(e) => updateHeader({ sticky: e.target.checked })}
            />
            <span>Sticky Header</span>
          </label>
          <label className="flex items-center gap-1.5 cursor-pointer">
            <input
              type="checkbox"
              checked={h.showLanguageButton}
              onChange={(e) => updateHeader({ showLanguageButton: e.target.checked })}
            />
            <span>Language Toggle</span>
          </label>
          <label className="flex items-center gap-1.5 cursor-pointer">
            <input
              type="checkbox"
              checked={h.showCartButton}
              onChange={(e) => updateHeader({ showCartButton: e.target.checked })}
            />
            <span>Cart Button</span>
          </label>
          <label className="flex items-center gap-1.5 cursor-pointer">
            <input
              type="checkbox"
              checked={h.showLoginButton}
              onChange={(e) => updateHeader({ showLoginButton: e.target.checked })}
            />
            <span>Login Button</span>
          </label>
        </div>
      </div>

      {/* Navigation Tabs */}
      <div className="rounded-xl border border-slate-200 bg-white p-3.5 space-y-2.5">
        <div className="flex items-center justify-between">
          <span className="text-xs font-extrabold text-slate-900">Navigation Tabs</span>
          <button
            type="button"
            onClick={() =>
              updateHeader({
                navTabs: [
                  ...h.navTabs,
                  {
                    id: `tab_${Date.now()}`,
                    labelEn: 'New Tab',
                    labelBn: 'নতুন ট্যাব',
                    icon: 'sparkles',
                    targetType: 'tailoring',
                    visible: true,
                  },
                ],
              })
            }
            className="px-2.5 py-1 rounded-lg bg-indigo-50 text-indigo-800 text-[11px] font-bold flex items-center gap-1 cursor-pointer"
          >
            <Plus className="w-3 h-3" /> Add Tab
          </button>
        </div>
        <div className="space-y-2">
          {h.navTabs.map((tab, idx) => (
            <div key={tab.id} className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-extrabold text-slate-700">
                  Tab #{idx + 1}: {tab.labelEn}
                </span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    disabled={idx === 0}
                    onClick={() =>
                      updateHeader({ navTabs: reorderList(h.navTabs, idx, idx - 1) })
                    }
                    className="p-1 rounded border border-slate-200 bg-white disabled:opacity-30 cursor-pointer"
                  >
                    <ArrowUp className="w-3 h-3" />
                  </button>
                  <button
                    type="button"
                    disabled={idx === h.navTabs.length - 1}
                    onClick={() =>
                      updateHeader({ navTabs: reorderList(h.navTabs, idx, idx + 1) })
                    }
                    className="p-1 rounded border border-slate-200 bg-white disabled:opacity-30 cursor-pointer"
                  >
                    <ArrowDown className="w-3 h-3" />
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      updateHeader({
                        navTabs: h.navTabs.map((x, i) =>
                          i === idx ? { ...x, visible: !x.visible } : x
                        ),
                      })
                    }
                    className="p-1 rounded border border-slate-200 bg-white cursor-pointer"
                  >
                    {tab.visible ? (
                      <Eye className="w-3 h-3 text-emerald-700" />
                    ) : (
                      <EyeOff className="w-3 h-3 text-slate-400" />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      updateHeader({ navTabs: h.navTabs.filter((_, i) => i !== idx) })
                    }
                    className="p-1 rounded border border-rose-200 bg-white text-rose-600 cursor-pointer"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                <input
                  type="text"
                  value={tab.labelEn}
                  onChange={(e) =>
                    updateHeader({
                      navTabs: h.navTabs.map((x, i) =>
                        i === idx ? { ...x, labelEn: e.target.value } : x
                      ),
                    })
                  }
                  placeholder="Label EN"
                  className="p-1.5 bg-white border border-slate-300 rounded text-xs"
                />
                <input
                  type="text"
                  value={tab.labelBn}
                  onChange={(e) =>
                    updateHeader({
                      navTabs: h.navTabs.map((x, i) =>
                        i === idx ? { ...x, labelBn: e.target.value } : x
                      ),
                    })
                  }
                  placeholder="Label BN"
                  className="p-1.5 bg-white border border-slate-300 rounded text-xs"
                />
                <select
                  value={tab.icon}
                  onChange={(e) =>
                    updateHeader({
                      navTabs: h.navTabs.map((x, i) =>
                        i === idx ? { ...x, icon: e.target.value as CustomIconName } : x
                      ),
                    })
                  }
                  className="p-1.5 bg-white border border-slate-300 rounded text-xs"
                >
                  {ICON_OPTIONS.map((ic) => (
                    <option key={ic.value} value={ic.value}>
                      {ic.label}
                    </option>
                  ))}
                </select>
                <select
                  value={tab.targetType}
                  onChange={(e) =>
                    updateHeader({
                      navTabs: h.navTabs.map((x, i) =>
                        i === idx ? { ...x, targetType: e.target.value as NavTargetType } : x
                      ),
                    })
                  }
                  className="p-1.5 bg-white border border-slate-300 rounded text-xs"
                >
                  {TARGET_OPTIONS.map((t) => (
                    <option key={t.value} value={t.value}>
                      {t.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};

export const HeroInspector: React.FC<{
  config: HomepageCustomizationConfig;
  updateConfig: (fn: (prev: HomepageCustomizationConfig) => HomepageCustomizationConfig) => void;
}> = ({ config, updateConfig }) => {
  const hero = config.hero;
  const updateHero = (patch: Partial<HomepageCustomizationConfig['hero']>) => {
    updateConfig((prev) => ({
      ...prev,
      hero: { ...prev.hero, ...patch },
    }));
  };

  return (
    <div className="space-y-4">
      <div>
        <h3 className="text-sm font-extrabold text-slate-950 flex items-center gap-1.5">
          <Sparkles className="w-4 h-4 text-indigo-700" />
          <span>Hero Banner Section</span>
        </h3>
        <p className="text-[11px] text-slate-600 mt-0.5">
          Customize hero background (solid, gradient, image + overlay), typography sizing, and CTAs.
        </p>
      </div>

      <SurfaceBackgroundEditor
        title="Hero Banner Background & Ink"
        surface={hero.surfaceBackground}
        onChange={(nextSurface) =>
          updateHero({
            surfaceBackground: nextSurface,
            bgType: nextSurface.mode,
            bgSolidColor: nextSurface.solidColor,
            bgGradientFrom: nextSurface.gradientFrom,
            bgGradientVia: nextSurface.gradientVia || '',
            bgGradientTo: nextSurface.gradientTo,
            bgImageUrl: nextSurface.imageUrl,
            bgOverlayOpacity: nextSurface.overlayOpacity,
            overlayColor: nextSurface.overlayColor,
          })
        }
        textColor={hero.textColor}
        mutedTextColor={hero.mutedTextColor || hero.textColor}
        borderColor={hero.borderColor || '#9BA3B0'}
        onColorsChange={(colors) =>
          updateHero({
            ...(colors.textColor ? { textColor: colors.textColor } : {}),
            ...(colors.mutedTextColor ? { mutedTextColor: colors.mutedTextColor } : {}),
            ...(colors.borderColor ? { borderColor: colors.borderColor } : {}),
          })
        }
      />

      <div className="rounded-xl border border-slate-200 bg-white p-3.5 space-y-3">
        <span className="block text-xs font-extrabold text-slate-900">
          Hero Content, Sizing & Layout
        </span>
        <div className="grid grid-cols-3 gap-2">
          <div>
            <label className="block text-[11px] font-bold text-slate-800 mb-1">
              Layout Split
            </label>
            <select
              value={hero.layoutOrder}
              onChange={(e) =>
                updateHero({
                  layoutOrder: e.target.value as
                    | 'text_left_card_right'
                    | 'card_left_text_right'
                    | 'stacked',
                })
              }
              className="w-full p-2 bg-slate-50 border border-slate-300 rounded-lg text-xs"
            >
              <option value="text_left_card_right">Text Left / Card Right</option>
              <option value="card_left_text_right">Card Left / Text Right</option>
              <option value="stacked">Stacked</option>
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-bold text-slate-800 mb-1">
              Heading Scale
            </label>
            <select
              value={hero.headingSize}
              onChange={(e) =>
                updateHero({ headingSize: e.target.value as 'sm' | 'md' | 'lg' | 'xl' })
              }
              className="w-full p-2 bg-slate-50 border border-slate-300 rounded-lg text-xs"
            >
              <option value="sm">Compact</option>
              <option value="md">Medium</option>
              <option value="lg">Large</option>
              <option value="xl">Extra Large</option>
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-bold text-slate-800 mb-1">
              Hero Padding
            </label>
            <select
              value={hero.paddingSize || 'standard'}
              onChange={(e) =>
                updateHero({ paddingSize: e.target.value as 'compact' | 'standard' | 'spacious' })
              }
              className="w-full p-2 bg-slate-50 border border-slate-300 rounded-lg text-xs"
            >
              <option value="compact">Compact</option>
              <option value="standard">Standard</option>
              <option value="spacious">Spacious</option>
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <div>
            <label className="block text-[11px] font-bold text-slate-800 mb-1">
              Headline (EN)
            </label>
            <textarea
              rows={2}
              value={hero.headingEn}
              onChange={(e) => updateHero({ headingEn: e.target.value })}
              className="w-full p-2 bg-slate-50 border border-slate-300 rounded-lg text-xs"
            />
          </div>
          <div>
            <label className="block text-[11px] font-bold text-slate-800 mb-1">
              Headline (BN)
            </label>
            <textarea
              rows={2}
              value={hero.headingBn}
              onChange={(e) => updateHero({ headingBn: e.target.value })}
              className="w-full p-2 bg-slate-50 border border-slate-300 rounded-lg text-xs"
            />
          </div>
          <div>
            <label className="block text-[11px] font-bold text-slate-800 mb-1">
              Subtitle (EN)
            </label>
            <textarea
              rows={2}
              value={hero.subtitleEn}
              onChange={(e) => updateHero({ subtitleEn: e.target.value })}
              className="w-full p-2 bg-slate-50 border border-slate-300 rounded-lg text-xs"
            />
          </div>
          <div>
            <label className="block text-[11px] font-bold text-slate-800 mb-1">
              Subtitle (BN)
            </label>
            <textarea
              rows={2}
              value={hero.subtitleBn}
              onChange={(e) => updateHero({ subtitleBn: e.target.value })}
              className="w-full p-2 bg-slate-50 border border-slate-300 rounded-lg text-xs"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-4 text-xs font-semibold text-slate-800">
          <label className="flex items-center gap-1.5 cursor-pointer">
            <input
              type="checkbox"
              checked={hero.showTopBadge}
              onChange={(e) => updateHero({ showTopBadge: e.target.checked })}
            />
            <span>Show Top Pill Badge</span>
          </label>
          <label className="flex items-center gap-1.5 cursor-pointer">
            <input
              type="checkbox"
              checked={hero.showSubtitle}
              onChange={(e) => updateHero({ showSubtitle: e.target.checked })}
            />
            <span>Show Subtitle</span>
          </label>
        </div>

        {hero.showTopBadge && (
          <div className="grid grid-cols-2 gap-2 pt-1">
            <input
              type="text"
              value={hero.topBadgeEn}
              onChange={(e) => updateHero({ topBadgeEn: e.target.value })}
              placeholder="Badge EN"
              className="p-1.5 bg-slate-50 border border-slate-300 rounded text-xs"
            />
            <input
              type="text"
              value={hero.topBadgeBn}
              onChange={(e) => updateHero({ topBadgeBn: e.target.value })}
              placeholder="Badge BN"
              className="p-1.5 bg-slate-50 border border-slate-300 rounded text-xs"
            />
          </div>
        )}
      </div>

      {/* Hero Action Buttons */}
      <div className="rounded-xl border border-slate-200 bg-white p-3.5 space-y-2.5">
        <div className="flex items-center justify-between">
          <span className="text-xs font-extrabold text-slate-900">Hero Buttons</span>
          <button
            type="button"
            onClick={() =>
              updateHero({
                buttons: [
                  ...hero.buttons,
                  {
                    id: `hero_btn_${Date.now()}`,
                    labelEn: 'Action Button',
                    labelBn: 'অ্যাকশন বাটন',
                    targetType: 'tailoring',
                    bgColor: '#FCFBF8',
                    textColor: '#0F172A',
                    icon: 'sparkles',
                    visible: true,
                  },
                ],
              })
            }
            className="px-2.5 py-1 rounded-lg bg-indigo-50 text-indigo-800 text-[11px] font-bold flex items-center gap-1 cursor-pointer"
          >
            <Plus className="w-3 h-3" /> Add Button
          </button>
        </div>
        {hero.buttons.map((btn, idx) => (
          <div key={btn.id} className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-extrabold text-slate-700">
                Button #{idx + 1}: {btn.labelEn}
              </span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() =>
                    updateHero({
                      buttons: hero.buttons.map((b, i) =>
                        i === idx ? { ...b, visible: !b.visible } : b
                      ),
                    })
                  }
                  className="p-1 rounded border border-slate-200 bg-white cursor-pointer"
                >
                  {btn.visible ? (
                    <Eye className="w-3 h-3 text-emerald-700" />
                  ) : (
                    <EyeOff className="w-3 h-3 text-slate-400" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={() =>
                    updateHero({ buttons: hero.buttons.filter((_, i) => i !== idx) })
                  }
                  className="p-1 rounded border border-rose-200 bg-white text-rose-600 cursor-pointer"
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              </div>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
              <input
                type="text"
                value={btn.labelEn}
                onChange={(e) =>
                  updateHero({
                    buttons: hero.buttons.map((b, i) =>
                      i === idx ? { ...b, labelEn: e.target.value } : b
                    ),
                  })
                }
                placeholder="Label EN"
                className="p-1.5 bg-white border border-slate-300 rounded text-xs"
              />
              <input
                type="text"
                value={btn.labelBn}
                onChange={(e) =>
                  updateHero({
                    buttons: hero.buttons.map((b, i) =>
                      i === idx ? { ...b, labelBn: e.target.value } : b
                    ),
                  })
                }
                placeholder="Label BN"
                className="p-1.5 bg-white border border-slate-300 rounded text-xs"
              />
              <ColorPickerField
                label="Fill"
                value={btn.bgColor}
                onChange={(val) =>
                  updateHero({
                    buttons: hero.buttons.map((b, i) =>
                      i === idx ? { ...b, bgColor: val } : b
                    ),
                  })
                }
              />
              <ColorPickerField
                label="Text"
                value={btn.textColor}
                onChange={(val) =>
                  updateHero({
                    buttons: hero.buttons.map((b, i) =>
                      i === idx ? { ...b, textColor: val } : b
                    ),
                  })
                }
              />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};

export const HeroCardInspector: React.FC<{
  config: HomepageCustomizationConfig;
  updateConfig: (fn: (prev: HomepageCustomizationConfig) => HomepageCustomizationConfig) => void;
}> = ({ config, updateConfig }) => {
  const sc = config.hero.shopCard;
  const updateShopCard = (patch: Partial<HomepageCustomizationConfig['hero']['shopCard']>) => {
    updateConfig((prev) => ({
      ...prev,
      hero: {
        ...prev.hero,
        shopCard: { ...prev.hero.shopCard, ...patch },
      },
    }));
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h3 className="text-sm font-extrabold text-slate-950 flex items-center gap-1.5">
            <Store className="w-4 h-4 text-indigo-700" />
            <span>Hero Atelier Info Card</span>
          </h3>
          <p className="text-[11px] text-slate-600 mt-0.5">
            Customize the right-side Atelier info card background, logo, and rows.
          </p>
        </div>
        <label className="flex items-center gap-1.5 text-xs font-bold text-slate-800 cursor-pointer">
          <input
            type="checkbox"
            checked={sc.visible}
            onChange={(e) => updateShopCard({ visible: e.target.checked })}
          />
          <span>Show Card</span>
        </label>
      </div>

      <SurfaceBackgroundEditor
        title="Shop Card Background & Ink"
        surface={sc.surfaceBackground}
        onChange={(nextSurface) =>
          updateShopCard({
            surfaceBackground: nextSurface,
            bgColor: nextSurface.solidColor,
          })
        }
        textColor={sc.textColor}
        mutedTextColor={sc.mutedTextColor || sc.textColor}
        borderColor={sc.borderColor || '#C5CBD4'}
        onColorsChange={(colors) =>
          updateShopCard({
            ...(colors.textColor ? { textColor: colors.textColor } : {}),
            ...(colors.mutedTextColor ? { mutedTextColor: colors.mutedTextColor } : {}),
            ...(colors.borderColor ? { borderColor: colors.borderColor } : {}),
          })
        }
      />

      <div className="rounded-xl border border-slate-200 bg-white p-3.5 space-y-2.5">
        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className="block text-[11px] font-bold text-slate-800 mb-1">
              Card Title Override
            </label>
            <input
              type="text"
              value={sc.customTitle}
              onChange={(e) => updateShopCard({ customTitle: e.target.value })}
              placeholder="Digital Dorji Atelier"
              className="w-full p-2 bg-slate-50 border border-slate-300 rounded-lg text-xs"
            />
          </div>
          <ColorPickerField
            label="Icon Box Color"
            value={sc.iconBgColor}
            onChange={(val) => updateShopCard({ iconBgColor: val })}
          />
        </div>
        <ImageUploadControl
          label="Shop Card Logo Image"
          imageUrl={sc.logoImageUrl}
          onChange={(url) => updateShopCard({ logoImageUrl: url })}
        />
        <div className="grid grid-cols-2 gap-2 pt-1">
          <input
            type="text"
            value={sc.statusBadgeEn}
            onChange={(e) => updateShopCard({ statusBadgeEn: e.target.value })}
            placeholder="Status Badge EN"
            className="p-1.5 bg-slate-50 border border-slate-300 rounded text-xs"
          />
          <input
            type="text"
            value={sc.guaranteeTextEn}
            onChange={(e) => updateShopCard({ guaranteeTextEn: e.target.value })}
            placeholder="Guarantee Text EN"
            className="p-1.5 bg-slate-50 border border-slate-300 rounded text-xs"
          />
        </div>
      </div>
    </div>
  );
};

export const DivisionsInspector: React.FC<{
  config: HomepageCustomizationConfig;
  updateConfig: (fn: (prev: HomepageCustomizationConfig) => HomepageCustomizationConfig) => void;
}> = ({ config, updateConfig }) => {
  const div = config.divisions;
  const updateDiv = (patch: Partial<HomepageCustomizationConfig['divisions']>) => {
    updateConfig((prev) => ({
      ...prev,
      divisions: { ...prev.divisions, ...patch },
    }));
  };

  return (
    <div className="space-y-4">
      <div>
        <h3 className="text-sm font-extrabold text-slate-950 flex items-center gap-1.5">
          <Layers className="w-4 h-4 text-indigo-700" />
          <span>Service & Product Divisions</span>
        </h3>
        <p className="text-[11px] text-slate-600 mt-0.5">
          Customize section background, column grid, and individual division cards.
        </p>
      </div>

      <SurfaceBackgroundEditor
        title="Divisions Section Container Background"
        surface={div.surfaceBackground}
        onChange={(nextSurface) => updateDiv({ surfaceBackground: nextSurface })}
        textColor={div.textColor || config.pageTheme.primaryTextColor}
        mutedTextColor={div.mutedTextColor || config.pageTheme.mutedTextColor || '#334155'}
        borderColor={div.borderColor || '#DCE0E6'}
        onColorsChange={(colors) =>
          updateDiv({
            ...(colors.textColor ? { textColor: colors.textColor } : {}),
            ...(colors.mutedTextColor ? { mutedTextColor: colors.mutedTextColor } : {}),
            ...(colors.borderColor ? { borderColor: colors.borderColor } : {}),
          })
        }
      />

      <div className="rounded-xl border border-slate-200 bg-white p-3.5 space-y-2.5">
        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className="block text-[11px] font-bold text-slate-800 mb-1">
              Section Title (EN)
            </label>
            <input
              type="text"
              value={div.titleEn}
              onChange={(e) => updateDiv({ titleEn: e.target.value })}
              className="w-full p-2 bg-slate-50 border border-slate-300 rounded-lg text-xs"
            />
          </div>
          <div>
            <label className="block text-[11px] font-bold text-slate-800 mb-1">
              Columns
            </label>
            <select
              value={div.columns}
              onChange={(e) => updateDiv({ columns: Number(e.target.value) as 1 | 2 | 3 })}
              className="w-full p-2 bg-slate-50 border border-slate-300 rounded-lg text-xs"
            >
              <option value={1}>1 Column</option>
              <option value={2}>2 Columns</option>
              <option value={3}>3 Columns</option>
            </select>
          </div>
        </div>
      </div>

      {div.cards.map((card, idx) => (
        <div key={card.id} className="rounded-xl border border-slate-200 bg-white p-3.5 space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-extrabold text-slate-900">
              Card #{idx + 1}: {card.titleEn}
            </span>
            <button
              type="button"
              onClick={() =>
                updateDiv({
                  cards: div.cards.map((c, i) =>
                    i === idx ? { ...c, visible: !c.visible } : c
                  ),
                })
              }
              className="p-1 rounded border border-slate-200 cursor-pointer"
            >
              {card.visible ? (
                <Eye className="w-3.5 h-3.5 text-emerald-700" />
              ) : (
                <EyeOff className="w-3.5 h-3.5 text-slate-400" />
              )}
            </button>
          </div>

          <SurfaceBackgroundEditor
            title="Card Background & Ink"
            surface={
              card.surfaceBackground ||
              createSurfaceBackground({ mode: 'solid', solidColor: card.cardBgColor })
            }
            onChange={(nextSurface) =>
              updateDiv({
                cards: div.cards.map((c, i) =>
                  i === idx
                    ? { ...c, surfaceBackground: nextSurface, cardBgColor: nextSurface.solidColor }
                    : c
                ),
              })
            }
            textColor={card.textColor || '#0F172A'}
            mutedTextColor={card.mutedTextColor || '#334155'}
            borderColor={card.borderColor || '#C5CBD4'}
            onColorsChange={(colors) =>
              updateDiv({
                cards: div.cards.map((c, i) =>
                  i === idx ? { ...c, ...colors } : c
                ),
              })
            }
            showBlurOption={false}
          />

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <input
              type="text"
              value={card.titleEn}
              onChange={(e) =>
                updateDiv({
                  cards: div.cards.map((c, i) =>
                    i === idx ? { ...c, titleEn: e.target.value } : c
                  ),
                })
              }
              placeholder="Title EN"
              className="p-1.5 bg-slate-50 border border-slate-300 rounded text-xs font-bold"
            />
            <input
              type="text"
              value={card.buttonLabelEn}
              onChange={(e) =>
                updateDiv({
                  cards: div.cards.map((c, i) =>
                    i === idx ? { ...c, buttonLabelEn: e.target.value } : c
                  ),
                })
              }
              placeholder="Button Label EN"
              className="p-1.5 bg-slate-50 border border-slate-300 rounded text-xs"
            />
          </div>
          <ImageUploadControl
            label="Card Photo (Optional)"
            imageUrl={card.imageUrl}
            onChange={(url) =>
              updateDiv({
                cards: div.cards.map((c, i) =>
                  i === idx ? { ...c, imageUrl: url } : c
                ),
              })
            }
          />
        </div>
      ))}
    </div>
  );
};

export const ProcessCardInspector: React.FC<{
  config: HomepageCustomizationConfig;
  updateConfig: (fn: (prev: HomepageCustomizationConfig) => HomepageCustomizationConfig) => void;
}> = ({ config, updateConfig }) => {
  const pc = config.processCoverage;
  const updatePc = (patch: Partial<HomepageCustomizationConfig['processCoverage']>) => {
    updateConfig((prev) => ({
      ...prev,
      processCoverage: { ...prev.processCoverage, ...patch },
    }));
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h3 className="text-sm font-extrabold text-slate-950 flex items-center gap-1.5">
            <Workflow className="w-4 h-4 text-indigo-700" />
            <span>Process Card (“How Digital Dorji Serves You”)</span>
          </h3>
          <p className="text-[11px] text-slate-600 mt-0.5">
            Customize the Process Card background, step box colors, and step descriptions.
          </p>
        </div>
        <label className="flex items-center gap-1.5 text-xs font-bold text-slate-800 cursor-pointer">
          <input
            type="checkbox"
            checked={pc.showProcessCard}
            onChange={(e) => updatePc({ showProcessCard: e.target.checked })}
          />
          <span>Show Card</span>
        </label>
      </div>

      <SurfaceBackgroundEditor
        title="Process Card Background & Ink"
        surface={pc.processSurface}
        onChange={(nextSurface) =>
          updatePc({
            processSurface: nextSurface,
            processCardBgColor: nextSurface.solidColor,
          })
        }
        textColor={pc.processTextColor || '#0F172A'}
        mutedTextColor={pc.processMutedTextColor || '#334155'}
        borderColor={pc.processBorderColor || '#C5CBD4'}
        onColorsChange={(colors) =>
          updatePc({
            ...(colors.textColor ? { processTextColor: colors.textColor } : {}),
            ...(colors.mutedTextColor ? { processMutedTextColor: colors.mutedTextColor } : {}),
            ...(colors.borderColor ? { processBorderColor: colors.borderColor } : {}),
          })
        }
      />

      <div className="rounded-xl border border-slate-200 bg-white p-3.5 space-y-2.5">
        <span className="block text-xs font-extrabold text-slate-900">
          Card Header & Step Tile Colors
        </span>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <input
            type="text"
            value={pc.processBadgeEn}
            onChange={(e) => updatePc({ processBadgeEn: e.target.value })}
            placeholder="Kicker EN"
            className="p-2 bg-slate-50 border border-slate-300 rounded-lg text-xs"
          />
          <input
            type="text"
            value={pc.processTitleEn}
            onChange={(e) => updatePc({ processTitleEn: e.target.value })}
            placeholder="Card Title EN"
            className="p-2 bg-slate-50 border border-slate-300 rounded-lg text-xs font-bold"
          />
          <input
            type="text"
            value={pc.processTitleBn}
            onChange={(e) => updatePc({ processTitleBn: e.target.value })}
            placeholder="Card Title BN"
            className="p-2 bg-slate-50 border border-slate-300 rounded-lg text-xs"
          />
          <select
            value={pc.layoutOrder}
            onChange={(e) =>
              updatePc({
                layoutOrder: e.target.value as 'process_left' | 'coverage_left' | 'stacked',
              })
            }
            className="p-2 bg-slate-50 border border-slate-300 rounded-lg text-xs"
          >
            <option value="process_left">Process Left / Coverage Right</option>
            <option value="coverage_left">Coverage Left / Process Right</option>
            <option value="stacked">Stacked Full Width</option>
          </select>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1">
          <ColorPickerField
            label="Step Badge Bg"
            value={pc.stepBadgeBgColor || '#2C3A52'}
            onChange={(val) => updatePc({ stepBadgeBgColor: val })}
          />
          <ColorPickerField
            label="Step Badge Text"
            value={pc.stepBadgeTextColor || '#FCFBF8'}
            onChange={(val) => updatePc({ stepBadgeTextColor: val })}
          />
          <ColorPickerField
            label="Step Tile Text"
            value={pc.stepTextColor || '#0F172A'}
            onChange={(val) => updatePc({ stepTextColor: val })}
          />
          <ColorPickerField
            label="Step Tile Border"
            value={pc.stepBorderColor || '#DCE0E6'}
            onChange={(val) => updatePc({ stepBorderColor: val })}
          />
        </div>
      </div>

      <div className="rounded-xl border border-slate-200 bg-white p-3.5 space-y-2.5">
        <div className="flex items-center justify-between">
          <span className="text-xs font-extrabold text-slate-900">Process Steps</span>
          <button
            type="button"
            onClick={() =>
              updatePc({
                steps: [
                  ...pc.steps,
                  {
                    id: `step_${Date.now()}`,
                    stepBadge: `Step 0${pc.steps.length + 1}`,
                    icon: 'sparkles',
                    titleEn: 'New Step',
                    titleBn: 'নতুন ধাপ',
                    descriptionEn: 'Describe this step.',
                    descriptionBn: 'ধাপের বিবরণ।',
                    bgColor: '#F4F1EA',
                    visible: true,
                  },
                ],
              })
            }
            className="px-2.5 py-1 rounded-lg bg-indigo-50 text-indigo-800 text-[11px] font-bold flex items-center gap-1 cursor-pointer"
          >
            <Plus className="w-3 h-3" /> Add Step
          </button>
        </div>

        {pc.steps.map((step, idx) => (
          <div key={step.id} className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-extrabold text-slate-700">
                {step.stepBadge}: {step.titleEn}
              </span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() =>
                    updatePc({
                      steps: pc.steps.map((s, i) =>
                        i === idx ? { ...s, visible: !s.visible } : s
                      ),
                    })
                  }
                  className="p-1 rounded border border-slate-200 bg-white cursor-pointer"
                >
                  {step.visible ? (
                    <Eye className="w-3 h-3 text-emerald-700" />
                  ) : (
                    <EyeOff className="w-3 h-3 text-slate-400" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={() =>
                    updatePc({ steps: pc.steps.filter((_, i) => i !== idx) })
                  }
                  className="p-1 rounded border border-rose-200 bg-white text-rose-600 cursor-pointer"
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-1.5">
              <input
                type="text"
                value={step.stepBadge}
                onChange={(e) =>
                  updatePc({
                    steps: pc.steps.map((s, i) =>
                      i === idx ? { ...s, stepBadge: e.target.value } : s
                    ),
                  })
                }
                className="p-1.5 bg-white border border-slate-300 rounded text-xs"
              />
              <input
                type="text"
                value={step.titleEn}
                onChange={(e) =>
                  updatePc({
                    steps: pc.steps.map((s, i) =>
                      i === idx ? { ...s, titleEn: e.target.value } : s
                    ),
                  })
                }
                className="p-1.5 bg-white border border-slate-300 rounded text-xs font-bold"
              />
              <ColorPickerField
                label="Step Background"
                value={step.bgColor}
                onChange={(val) =>
                  updatePc({
                    steps: pc.steps.map((s, i) =>
                      i === idx ? { ...s, bgColor: val } : s
                    ),
                  })
                }
              />
            </div>
            <textarea
              rows={2}
              value={step.descriptionEn}
              onChange={(e) =>
                updatePc({
                  steps: pc.steps.map((s, i) =>
                    i === idx ? { ...s, descriptionEn: e.target.value } : s
                  ),
                })
              }
              className="w-full p-1.5 bg-white border border-slate-300 rounded text-xs"
            />
          </div>
        ))}
      </div>
    </div>
  );
};

export const CoverageCardInspector: React.FC<{
  config: HomepageCustomizationConfig;
  updateConfig: (fn: (prev: HomepageCustomizationConfig) => HomepageCustomizationConfig) => void;
}> = ({ config, updateConfig }) => {
  const pc = config.processCoverage;
  const updatePc = (patch: Partial<HomepageCustomizationConfig['processCoverage']>) => {
    updateConfig((prev) => ({
      ...prev,
      processCoverage: { ...prev.processCoverage, ...patch },
    }));
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h3 className="text-sm font-extrabold text-slate-950 flex items-center gap-1.5">
            <MapPin className="w-4 h-4 text-indigo-700" />
            <span>Delivery Coverage Card (“Where We Pickup & Deliver”)</span>
          </h3>
          <p className="text-[11px] text-slate-600 mt-0.5">
            Customize the Coverage Card background, delivery zone cards, badges, and footer links.
          </p>
        </div>
        <label className="flex items-center gap-1.5 text-xs font-bold text-slate-800 cursor-pointer">
          <input
            type="checkbox"
            checked={pc.showCoverageCard}
            onChange={(e) => updatePc({ showCoverageCard: e.target.checked })}
          />
          <span>Show Card</span>
        </label>
      </div>

      <SurfaceBackgroundEditor
        title="Coverage Card Background & Ink"
        surface={pc.coverageSurface}
        onChange={(nextSurface) =>
          updatePc({
            coverageSurface: nextSurface,
            coverageCardBgColor: nextSurface.solidColor,
          })
        }
        textColor={pc.coverageTextColor || '#0F172A'}
        mutedTextColor={pc.coverageMutedTextColor || '#334155'}
        borderColor={pc.coverageBorderColor || '#C5CBD4'}
        onColorsChange={(colors) =>
          updatePc({
            ...(colors.textColor ? { coverageTextColor: colors.textColor } : {}),
            ...(colors.mutedTextColor ? { coverageMutedTextColor: colors.mutedTextColor } : {}),
            ...(colors.borderColor ? { coverageBorderColor: colors.borderColor } : {}),
          })
        }
      />

      <div className="rounded-xl border border-slate-200 bg-white p-3.5 space-y-2.5">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <input
            type="text"
            value={pc.coverageBadgeEn}
            onChange={(e) => updatePc({ coverageBadgeEn: e.target.value })}
            placeholder="Kicker EN"
            className="p-2 bg-slate-50 border border-slate-300 rounded-lg text-xs"
          />
          <input
            type="text"
            value={pc.coverageTitleEn}
            onChange={(e) => updatePc({ coverageTitleEn: e.target.value })}
            placeholder="Card Title EN"
            className="p-2 bg-slate-50 border border-slate-300 rounded-lg text-xs font-bold"
          />
        </div>
        <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-800 cursor-pointer">
          <input
            type="checkbox"
            checked={pc.showBottomLinks}
            onChange={(e) => updatePc({ showBottomLinks: e.target.checked })}
          />
          <span>Show Bottom About & Contact Links</span>
        </label>
      </div>

      <div className="rounded-xl border border-slate-200 bg-white p-3.5 space-y-2.5">
        <div className="flex items-center justify-between">
          <span className="text-xs font-extrabold text-slate-900">Delivery Zone Cards</span>
          <button
            type="button"
            onClick={() =>
              updatePc({
                zones: [
                  ...pc.zones,
                  {
                    id: `zone_${Date.now()}`,
                    icon: 'truck',
                    titleEn: 'New Delivery Zone',
                    titleBn: 'নতুন ডেলিভারি জোন',
                    badgeText: 'Active',
                    badgeBgColor: '#2C3A52',
                    badgeTextColor: '#FCFBF8',
                    descriptionEn: 'Coverage details.',
                    descriptionBn: 'বিস্তারিত তথ্য।',
                    bgColor: '#E8ECF2',
                    textColor: '#0F172A',
                    borderColor: '#C5CBD4',
                    visible: true,
                  },
                ],
              })
            }
            className="px-2.5 py-1 rounded-lg bg-indigo-50 text-indigo-800 text-[11px] font-bold flex items-center gap-1 cursor-pointer"
          >
            <Plus className="w-3 h-3" /> Add Zone
          </button>
        </div>

        {pc.zones.map((zone, idx) => (
          <div key={zone.id} className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-extrabold text-slate-700">{zone.titleEn}</span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() =>
                    updatePc({
                      zones: pc.zones.map((z, i) =>
                        i === idx ? { ...z, visible: !z.visible } : z
                      ),
                    })
                  }
                  className="p-1 rounded border border-slate-200 bg-white cursor-pointer"
                >
                  {zone.visible ? (
                    <Eye className="w-3 h-3 text-emerald-700" />
                  ) : (
                    <EyeOff className="w-3 h-3 text-slate-400" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={() =>
                    updatePc({ zones: pc.zones.filter((_, i) => i !== idx) })
                  }
                  className="p-1 rounded border border-rose-200 bg-white text-rose-600 cursor-pointer"
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
              <input
                type="text"
                value={zone.titleEn}
                onChange={(e) =>
                  updatePc({
                    zones: pc.zones.map((z, i) =>
                      i === idx ? { ...z, titleEn: e.target.value } : z
                    ),
                  })
                }
                className="p-1.5 bg-white border border-slate-300 rounded text-xs font-bold"
              />
              <input
                type="text"
                value={zone.badgeText}
                onChange={(e) =>
                  updatePc({
                    zones: pc.zones.map((z, i) =>
                      i === idx ? { ...z, badgeText: e.target.value } : z
                    ),
                  })
                }
                className="p-1.5 bg-white border border-slate-300 rounded text-xs"
              />
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
              <ColorPickerField
                label="Zone Bg"
                value={zone.bgColor}
                onChange={(val) =>
                  updatePc({
                    zones: pc.zones.map((z, i) =>
                      i === idx ? { ...z, bgColor: val } : z
                    ),
                  })
                }
              />
              <ColorPickerField
                label="Zone Text"
                value={zone.textColor}
                onChange={(val) =>
                  updatePc({
                    zones: pc.zones.map((z, i) =>
                      i === idx ? { ...z, textColor: val } : z
                    ),
                  })
                }
              />
              <ColorPickerField
                label="Badge Bg"
                value={zone.badgeBgColor}
                onChange={(val) =>
                  updatePc({
                    zones: pc.zones.map((z, i) =>
                      i === idx ? { ...z, badgeBgColor: val } : z
                    ),
                  })
                }
              />
              <ColorPickerField
                label="Badge Text"
                value={zone.badgeTextColor}
                onChange={(val) =>
                  updatePc({
                    zones: pc.zones.map((z, i) =>
                      i === idx ? { ...z, badgeTextColor: val } : z
                    ),
                  })
                }
              />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};

export const FooterInspector: React.FC<{
  config: HomepageCustomizationConfig;
  updateConfig: (fn: (prev: HomepageCustomizationConfig) => HomepageCustomizationConfig) => void;
}> = ({ config, updateConfig }) => {
  const f = config.footer;
  const updateFooter = (patch: Partial<HomepageCustomizationConfig['footer']>) => {
    updateConfig((prev) => ({
      ...prev,
      footer: { ...prev.footer, ...patch },
    }));
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h3 className="text-sm font-extrabold text-slate-950 flex items-center gap-1.5">
            <Footprints className="w-4 h-4 text-indigo-700" />
            <span>Site Footer</span>
          </h3>
          <p className="text-[11px] text-slate-600 mt-0.5">
            Customize footer background (solid, gradient, image + overlay), text contrast, and details.
          </p>
        </div>
        <label className="flex items-center gap-1.5 text-xs font-bold text-slate-800 cursor-pointer">
          <input
            type="checkbox"
            checked={f.visible}
            onChange={(e) => updateFooter({ visible: e.target.checked })}
          />
          <span>Show Footer</span>
        </label>
      </div>

      <SurfaceBackgroundEditor
        title="Footer Background & Ink Colors"
        surface={f.surfaceBackground}
        onChange={(nextSurface) =>
          updateFooter({
            surfaceBackground: nextSurface,
            bgColor: nextSurface.solidColor,
          })
        }
        textColor={f.textColor}
        mutedTextColor={f.mutedTextColor || f.textColor}
        borderColor={f.borderColor}
        onColorsChange={(colors) =>
          updateFooter({
            ...(colors.textColor ? { textColor: colors.textColor } : {}),
            ...(colors.mutedTextColor ? { mutedTextColor: colors.mutedTextColor } : {}),
            ...(colors.borderColor ? { borderColor: colors.borderColor } : {}),
          })
        }
      />

      <div className="rounded-xl border border-slate-200 bg-white p-3.5 space-y-2.5">
        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className="block text-[11px] font-bold text-slate-800 mb-1">
              Footer Brand Title
            </label>
            <input
              type="text"
              value={f.brandTitle}
              onChange={(e) => updateFooter({ brandTitle: e.target.value })}
              className="w-full p-2 bg-slate-50 border border-slate-300 rounded-lg text-xs font-bold"
            />
          </div>
          <div>
            <label className="block text-[11px] font-bold text-slate-800 mb-1">
              Footer Padding
            </label>
            <select
              value={f.paddingSize || 'standard'}
              onChange={(e) =>
                updateFooter({ paddingSize: e.target.value as 'compact' | 'standard' | 'spacious' })
              }
              className="w-full p-2 bg-slate-50 border border-slate-300 rounded-lg text-xs"
            >
              <option value="compact">Compact</option>
              <option value="standard">Standard</option>
              <option value="spacious">Spacious</option>
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-bold text-slate-800 mb-1">
              Phone
            </label>
            <input
              type="text"
              value={f.phone}
              onChange={(e) => updateFooter({ phone: e.target.value })}
              className="w-full p-2 bg-slate-50 border border-slate-300 rounded-lg text-xs font-mono"
            />
          </div>
          <div>
            <label className="block text-[11px] font-bold text-slate-800 mb-1">
              Email
            </label>
            <input
              type="text"
              value={f.email}
              onChange={(e) => updateFooter({ email: e.target.value })}
              className="w-full p-2 bg-slate-50 border border-slate-300 rounded-lg text-xs"
            />
          </div>
        </div>

        <ImageUploadControl
          label="Footer Logo Image"
          imageUrl={f.logoImageUrl}
          onChange={(url) => updateFooter({ logoImageUrl: url })}
        />

        <div>
          <label className="block text-[11px] font-bold text-slate-800 mb-1">
            Footer Description (EN)
          </label>
          <textarea
            rows={2}
            value={f.descriptionEn}
            onChange={(e) => updateFooter({ descriptionEn: e.target.value })}
            className="w-full p-2 bg-slate-50 border border-slate-300 rounded-lg text-xs"
          />
        </div>

        <div className="flex flex-wrap gap-4 pt-1 text-xs font-semibold text-slate-800">
          <label className="flex items-center gap-1.5 cursor-pointer">
            <input
              type="checkbox"
              checked={f.showLegalCol}
              onChange={(e) => updateFooter({ showLegalCol: e.target.checked })}
            />
            <span>Legal Column</span>
          </label>
          <label className="flex items-center gap-1.5 cursor-pointer">
            <input
              type="checkbox"
              checked={f.showCompanyCol}
              onChange={(e) => updateFooter({ showCompanyCol: e.target.checked })}
            />
            <span>Company Column</span>
          </label>
          <label className="flex items-center gap-1.5 cursor-pointer">
            <input
              type="checkbox"
              checked={f.showHotlineCol}
              onChange={(e) => updateFooter({ showHotlineCol: e.target.checked })}
            />
            <span>Hotline Column</span>
          </label>
        </div>
      </div>
    </div>
  );
};
