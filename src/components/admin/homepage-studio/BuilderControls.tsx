import React, { useRef, useState } from 'react';
import {
  createSurfaceBackground,
  GradientDirection,
  SurfaceBackgroundConfig,
} from '../../../data/defaultHomepageConfig';
import { uploadApi } from '../../../services/api';
import { getSuggestedContrastPalette } from '../../../utils/surfaceStyles';
import { Image as ImageIcon, Sparkles, Upload, X } from 'lucide-react';

export const ColorPickerField: React.FC<{
  label: string;
  value: string;
  onChange: (val: string) => void;
}> = ({ label, value, onChange }) => {
  const safeHex = /^#[0-9A-Fa-f]{6}$/.test(value) ? value : '#2C3A52';
  return (
    <div>
      <label className="block text-[11px] font-bold text-slate-800 mb-1">{label}</label>
      <div className="flex items-center gap-1.5">
        <input
          type="color"
          value={safeHex}
          onChange={(e) => onChange(e.target.value)}
          className="w-8 h-8 rounded-lg border border-slate-300 cursor-pointer p-0.5 bg-white shrink-0"
        />
        <input
          type="text"
          value={value || ''}
          onChange={(e) => onChange(e.target.value)}
          className="w-full p-1.5 bg-slate-50 border border-slate-300 rounded-lg text-xs text-slate-900 font-mono"
        />
      </div>
    </div>
  );
};

export const ImageUploadControl: React.FC<{
  label: string;
  imageUrl?: string;
  onChange: (url: string) => void;
  placeholder?: string;
}> = ({ label, imageUrl, onChange, placeholder = 'https://... or upload image' }) => {
  const [uploading, setUploading] = useState(false);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const res = await uploadApi.uploadImage(file);
      const uploadedUrl = res?.url || (res as any)?.imageUrl;
      if (uploadedUrl) {
        onChange(uploadedUrl);
      }
    } catch (err) {
      console.error('Image upload failed:', err);
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  return (
    <div className="space-y-1.5">
      <label className="block text-[11px] font-bold text-slate-800">{label}</label>
      <div className="flex flex-wrap items-center gap-2">
        {imageUrl ? (
          <div className="relative w-11 h-11 rounded-lg border border-slate-300 overflow-hidden bg-slate-100 shrink-0">
            <img src={imageUrl} alt={label} className="w-full h-full object-cover" />
            <button
              type="button"
              onClick={() => onChange('')}
              className="absolute top-0.5 right-0.5 bg-rose-600 text-white rounded-full p-0.5 hover:bg-rose-700 cursor-pointer"
              title="Remove image"
            >
              <X className="w-2.5 h-2.5" />
            </button>
          </div>
        ) : (
          <div className="w-11 h-11 rounded-lg border border-dashed border-slate-300 bg-slate-50 flex items-center justify-center text-slate-400 shrink-0">
            <ImageIcon className="w-4 h-4" />
          </div>
        )}

        <input
          type="text"
          value={imageUrl || ''}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          className="flex-1 min-w-[140px] p-2 bg-slate-50 border border-slate-300 rounded-lg text-xs text-slate-900 font-mono"
        />

        <input
          ref={fileRef}
          type="file"
          accept="image/*"
          onChange={handleFileChange}
          className="hidden"
        />
        <button
          type="button"
          onClick={() => fileRef.current?.click()}
          disabled={uploading}
          className="px-3 py-2 bg-indigo-50 hover:bg-indigo-100 text-indigo-800 border border-indigo-200 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer shrink-0 whitespace-nowrap"
        >
          <Upload className="w-3.5 h-3.5" />
          <span>{uploading ? 'Uploading...' : 'Upload'}</span>
        </button>
      </div>
    </div>
  );
};

interface SurfaceBackgroundEditorProps {
  title?: string;
  surface?: SurfaceBackgroundConfig;
  onChange: (nextSurface: SurfaceBackgroundConfig) => void;
  textColor?: string;
  mutedTextColor?: string;
  borderColor?: string;
  onColorsChange?: (colors: {
    textColor?: string;
    mutedTextColor?: string;
    borderColor?: string;
  }) => void;
  showBlurOption?: boolean;
}

const QUICK_SWATCHES = [
  '#FCFBF8',
  '#F4F1EA',
  '#EFECE6',
  '#E8ECF2',
  '#ECFDF5',
  '#EEF2FF',
  '#1E2530',
  '#2C3A52',
  '#0F172A',
  '#064E3B',
  '#1E1B4B',
  '#451A03',
];

const GRADIENT_DIRECTIONS: { value: GradientDirection; label: string }[] = [
  { value: 'to right', label: 'Left → Right' },
  { value: 'to bottom', label: 'Top → Bottom' },
  { value: '135deg', label: 'Diagonal ↘' },
  { value: '45deg', label: 'Diagonal ↗' },
  { value: 'radial', label: 'Radial Glow' },
];

export const SurfaceBackgroundEditor: React.FC<SurfaceBackgroundEditorProps> = ({
  title = 'Background & Surface Styling',
  surface,
  onChange,
  textColor,
  mutedTextColor,
  borderColor,
  onColorsChange,
  showBlurOption = true,
}) => {
  const cfg = createSurfaceBackground(surface);

  const updateSurface = (patch: Partial<SurfaceBackgroundConfig>) => {
    onChange({ ...cfg, ...patch });
  };

  const applyAutoContrast = () => {
    if (!onColorsChange) return;
    const suggested = getSuggestedContrastPalette(cfg);
    onColorsChange(suggested);
  };

  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-extrabold text-slate-900">{title}</span>
        {onColorsChange && (
          <button
            type="button"
            onClick={applyAutoContrast}
            className="px-2.5 py-1 rounded-lg bg-white hover:bg-indigo-50 text-indigo-800 border border-indigo-200 text-[11px] font-bold flex items-center gap-1 cursor-pointer whitespace-nowrap"
            title="Automatically pick crisp dark or light text & border contrast for this background"
          >
            <Sparkles className="w-3 h-3" />
            <span>Auto Contrast Text</span>
          </button>
        )}
      </div>

      {/* Mode Switcher */}
      <div className="grid grid-cols-3 gap-1 p-1 bg-slate-200/80 rounded-lg">
        {(
          [
            { id: 'solid', label: 'Solid Color' },
            { id: 'gradient', label: 'Gradient' },
            { id: 'image', label: 'Custom Image' },
          ] as const
        ).map((m) => (
          <button
            key={m.id}
            type="button"
            onClick={() => updateSurface({ mode: m.id })}
            className={`py-1.5 px-2 rounded-md text-xs font-bold transition-all cursor-pointer whitespace-nowrap ${
              cfg.mode === m.id
                ? 'bg-white text-slate-950 shadow-2xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {m.label}
          </button>
        ))}
      </div>

      {cfg.mode === 'solid' && (
        <div className="space-y-2.5">
          <ColorPickerField
            label="Background Color"
            value={cfg.solidColor}
            onChange={(val) => updateSurface({ solidColor: val })}
          />
          <div>
            <span className="block text-[11px] font-semibold text-slate-600 mb-1.5">
              Quick Palette Swatches
            </span>
            <div className="flex flex-wrap gap-1.5">
              {QUICK_SWATCHES.map((hex) => (
                <button
                  key={hex}
                  type="button"
                  onClick={() => updateSurface({ solidColor: hex })}
                  style={{ backgroundColor: hex }}
                  className={`w-6 h-6 rounded-md border cursor-pointer transition-transform hover:scale-110 ${
                    cfg.solidColor.toUpperCase() === hex
                      ? 'ring-2 ring-indigo-600 border-white'
                      : 'border-slate-300'
                  }`}
                  title={hex}
                />
              ))}
            </div>
          </div>
        </div>
      )}

      {cfg.mode === 'gradient' && (
        <div className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <ColorPickerField
              label="Start Color"
              value={cfg.gradientFrom}
              onChange={(val) => updateSurface({ gradientFrom: val })}
            />
            <ColorPickerField
              label="Middle (Optional)"
              value={cfg.gradientVia || cfg.gradientFrom}
              onChange={(val) => updateSurface({ gradientVia: val })}
            />
            <ColorPickerField
              label="End Color"
              value={cfg.gradientTo}
              onChange={(val) => updateSurface({ gradientTo: val })}
            />
          </div>

          <div className="flex items-center justify-between gap-2">
            <div className="flex-1">
              <label className="block text-[11px] font-bold text-slate-800 mb-1">
                Gradient Direction
              </label>
              <select
                value={cfg.gradientDirection}
                onChange={(e) =>
                  updateSurface({ gradientDirection: e.target.value as GradientDirection })
                }
                className="w-full p-2 bg-white border border-slate-300 rounded-lg text-xs font-semibold text-slate-900"
              >
                {GRADIENT_DIRECTIONS.map((d) => (
                  <option key={d.value} value={d.value}>
                    {d.label}
                  </option>
                ))}
              </select>
            </div>
            {cfg.gradientVia && (
              <button
                type="button"
                onClick={() => updateSurface({ gradientVia: '' })}
                className="mt-5 px-2.5 py-2 bg-white border border-slate-300 rounded-lg text-[11px] font-bold text-slate-700 hover:bg-slate-100 cursor-pointer whitespace-nowrap"
              >
                2-Stop Only
              </button>
            )}
          </div>
        </div>
      )}

      {cfg.mode === 'image' && (
        <div className="space-y-3">
          <ImageUploadControl
            label="Background Image (Upload or URL)"
            imageUrl={cfg.imageUrl}
            onChange={(url) => updateSurface({ imageUrl: url })}
          />

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-[11px] font-bold text-slate-800 mb-1">
                Image Fit
              </label>
              <select
                value={cfg.imageSize}
                onChange={(e) =>
                  updateSurface({ imageSize: e.target.value as 'cover' | 'contain' })
                }
                className="w-full p-2 bg-white border border-slate-300 rounded-lg text-xs font-semibold text-slate-900"
              >
                <option value="cover">Cover (Fill Surface)</option>
                <option value="contain">Contain (Show Whole Image)</option>
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-800 mb-1">
                Focal Position
              </label>
              <select
                value={cfg.imagePosition}
                onChange={(e) =>
                  updateSurface({
                    imagePosition: e.target.value as 'center' | 'top' | 'bottom',
                  })
                }
                className="w-full p-2 bg-white border border-slate-300 rounded-lg text-xs font-semibold text-slate-900"
              >
                <option value="center">Center</option>
                <option value="top">Top</option>
                <option value="bottom">Bottom</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 items-center">
            <ColorPickerField
              label="Overlay Tint Color"
              value={cfg.overlayColor || '#0F172A'}
              onChange={(val) => updateSurface({ overlayColor: val })}
            />
            <div>
              <div className="flex items-center justify-between text-[11px] font-bold text-slate-800 mb-1">
                <span>Overlay Opacity</span>
                <span className="font-mono tabular-nums">{cfg.overlayOpacity ?? 65}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={95}
                step={5}
                value={cfg.overlayOpacity ?? 65}
                onChange={(e) => updateSurface({ overlayOpacity: Number(e.target.value) })}
                className="w-full accent-indigo-700 cursor-pointer"
              />
            </div>
          </div>
        </div>
      )}

      {showBlurOption && (
        <label className="flex items-center gap-2 text-xs font-semibold text-slate-800 cursor-pointer pt-1">
          <input
            type="checkbox"
            checked={Boolean(cfg.backdropBlur)}
            onChange={(e) => updateSurface({ backdropBlur: e.target.checked })}
            className="rounded border-slate-300 text-indigo-700"
          />
          <span>Enable Frosted Backdrop Blur</span>
        </label>
      )}

      {onColorsChange && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-2 border-t border-slate-200">
          {textColor !== undefined && (
            <ColorPickerField
              label="Primary Text Color"
              value={textColor}
              onChange={(val) => onColorsChange({ textColor: val })}
            />
          )}
          {mutedTextColor !== undefined && (
            <ColorPickerField
              label="Secondary / Subtitle Text"
              value={mutedTextColor}
              onChange={(val) => onColorsChange({ mutedTextColor: val })}
            />
          )}
          {borderColor !== undefined && (
            <ColorPickerField
              label="Border / Divider Color"
              value={borderColor}
              onChange={(val) => onColorsChange({ borderColor: val })}
            />
          )}
        </div>
      )}
    </div>
  );
};
