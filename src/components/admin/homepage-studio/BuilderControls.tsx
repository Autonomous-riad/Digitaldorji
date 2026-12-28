import React, { useRef, useState } from 'react';
import {
  createSurfaceBackground,
  GradientDirection,
  SurfaceBackgroundConfig,
} from '../../../data/defaultHomepageConfig';
import { useTailor } from '../../../context/TailorContext';
import { uploadApi } from '../../../services/api';
import { getSuggestedContrastPalette } from '../../../utils/surfaceStyles';
import { toast } from 'sonner';
import {
  AlertCircle,
  ArrowUpRight,
  Image as ImageIcon,
  Link2,
  Palette,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';

export type StudioEditMode = 'quick' | 'advanced';

export const ColorPickerField: React.FC<{
  label: string;
  value: string;
  onChange: (val: string) => void;
}> = ({ label, value, onChange }) => {
  const safeHex = /^#[0-9A-Fa-f]{6}$/.test(value) ? value : '#2C3A52';
  return (
    <div>
      <label className="block text-[11px] font-bold text-[#1E293B] mb-1">{label}</label>
      <div className="flex items-center gap-1.5">
        <input
          type="color"
          value={safeHex}
          onChange={(e) => onChange(e.target.value)}
          className="w-10 h-10 rounded-lg border border-[#C5CBD4] cursor-pointer p-0.5 bg-[#FCFBF8] shrink-0"
        />
        <input
          type="text"
          value={value || ''}
          onChange={(e) => onChange(e.target.value)}
          className="w-full min-h-[40px] px-2.5 py-1.5 bg-[#F6F4EF] border border-[#C5CBD4] rounded-lg text-xs text-[#0F172A] font-mono"
        />
      </div>
    </div>
  );
};

export const ConfirmDeleteButton: React.FC<{
  onConfirm: () => void;
  title?: string;
  compact?: boolean;
}> = ({ onConfirm, title, compact = false }) => {
  const { t } = useTailor();
  const [confirming, setConfirming] = useState(false);

  if (confirming) {
    return (
      <div className="inline-flex items-center gap-1 bg-rose-50 border border-rose-300 rounded-lg p-0.5 shrink-0">
        <button
          type="button"
          onClick={() => {
            setConfirming(false);
            onConfirm();
          }}
          className="min-h-[36px] px-2.5 py-1 rounded-md bg-rose-700 hover:bg-rose-800 text-white text-[11px] font-bold cursor-pointer whitespace-nowrap transition-colors"
        >
          {t('Delete', 'মুছুন')}
        </button>
        <button
          type="button"
          onClick={() => setConfirming(false)}
          className="min-h-[36px] px-2 py-1 rounded-md bg-[#FCFBF8] hover:bg-[#EFECE6] text-[#334155] border border-[#C5CBD4] text-[11px] font-semibold cursor-pointer whitespace-nowrap transition-colors"
        >
          {t('Cancel', 'বাতিল')}
        </button>
      </div>
    );
  }

  return (
    <button
      type="button"
      onClick={() => setConfirming(true)}
      className={`${
        compact ? 'min-h-[40px] min-w-[40px]' : 'min-h-[44px] min-w-[44px]'
      } rounded-lg border border-rose-200 bg-[#FCFBF8] text-rose-700 hover:bg-rose-50 inline-flex items-center justify-center cursor-pointer transition-colors shrink-0`}
      title={title || t('Delete item', 'মুছে ফেলুন')}
      aria-label={title || t('Delete item', 'মুছে ফেলুন')}
    >
      <Trash2 className="w-4 h-4" />
    </button>
  );
};

export const SyncedSettingsNotice: React.FC<{
  title: string;
  description: string;
  previewItems?: { label: string; value: string }[];
  previewImageUrl?: string;
  actionLabel: string;
  onAction?: () => void;
}> = ({
  title,
  description,
  previewItems = [],
  previewImageUrl,
  actionLabel,
  onAction,
}) => {
  return (
    <div className="rounded-xl border border-[#DCE0E6] bg-[#FCFBF8] p-3.5 space-y-2.5">
      <div className="flex items-start justify-between gap-2.5">
        <div className="flex items-start gap-2.5 min-w-0">
          {previewImageUrl ? (
            <img
              src={previewImageUrl}
              alt={title}
              className="w-11 h-11 rounded-lg object-cover border border-[#DCE0E6] bg-[#F6F4EF] shrink-0"
            />
          ) : (
            <div className="w-9 h-9 rounded-lg bg-[#EFECE6] border border-[#DCE0E6] flex items-center justify-center text-[#1E293B] shrink-0">
              <Link2 className="w-4 h-4" />
            </div>
          )}
          <div className="min-w-0">
            <p className="text-xs font-bold text-[#0F172A]">{title}</p>
            <p className="text-[11px] text-[#475569] leading-relaxed mt-0.5">{description}</p>
          </div>
        </div>
      </div>

      {previewItems.length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 bg-[#F6F4EF] border border-[#DCE0E6] rounded-lg p-2.5">
          {previewItems.map((item, idx) => (
            <div key={idx} className="min-w-0">
              <span className="block text-[10px] font-semibold text-[#64748B]">{item.label}</span>
              <span className="block text-xs font-semibold text-[#0F172A] truncate">
                {item.value}
              </span>
            </div>
          ))}
        </div>
      )}

      {onAction && (
        <button
          type="button"
          onClick={onAction}
          className="w-full sm:w-auto min-h-[44px] px-3.5 py-2 rounded-xl bg-[#EFECE6] hover:bg-[#E2DFD7] text-[#0F172A] border border-[#DCE0E6] text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
        >
          <span>{actionLabel}</span>
          <ArrowUpRight className="w-3.5 h-3.5 shrink-0" />
        </button>
      )}
    </div>
  );
};

export const QuickModeAppearanceHint: React.FC<{
  onOpenAdvanced?: () => void;
}> = ({ onOpenAdvanced }) => {
  const { t } = useTailor();
  if (!onOpenAdvanced) return null;

  return (
    <div className="rounded-xl border border-dashed border-[#C5CBD4] bg-[#FCFBF8] px-3.5 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
      <div className="flex items-start gap-2 min-w-0">
        <Palette className="w-4 h-4 text-[#475569] shrink-0 mt-0.5" />
        <p className="text-xs text-[#475569] leading-snug">
          {t(
            'Need custom colors, gradients, fonts, or spacing for this section?',
            'এই অংশের রঙ, গ্রেডিয়েন্ট, ফন্ট বা স্পেসিং বদলাতে চান?'
          )}
        </p>
      </div>
      <button
        type="button"
        onClick={onOpenAdvanced}
        className="min-h-[44px] px-3.5 py-2 rounded-xl bg-[#EFECE6] hover:bg-[#E2DFD7] text-[#0F172A] border border-[#DCE0E6] text-xs font-bold whitespace-nowrap cursor-pointer transition-colors shrink-0"
      >
        {t('Open Advanced Look', 'অ্যাডভান্সড রঙ ও ফন্ট')}
      </button>
    </div>
  );
};

export const ImageUploadControl: React.FC<{
  label: string;
  imageUrl?: string;
  onChange: (url: string) => void;
  placeholder?: string;
}> = ({ label, imageUrl, onChange, placeholder }) => {
  const { t } = useTailor();
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadError(null);

    if (!file.type.startsWith('image/')) {
      const msg = t(
        'Please select a valid image file (JPG, PNG, or WebP).',
        'অনুগ্রহ করে সঠিক ছবি ফাইল (JPG, PNG বা WebP) নির্বাচন করুন।'
      );
      setUploadError(msg);
      toast.error(msg);
      if (fileRef.current) fileRef.current.value = '';
      return;
    }

    if (file.size > 5 * 1024 * 1024) {
      const msg = t(
        'Image is too large. Maximum size is 5MB.',
        'ছবিটি অনেক বড়। সর্বোচ্চ ৫ মেগাবাইট (5MB) ছবি আপলোড করা যাবে।'
      );
      setUploadError(msg);
      toast.error(msg);
      if (fileRef.current) fileRef.current.value = '';
      return;
    }

    setUploading(true);
    try {
      const res = await uploadApi.uploadImage(file);
      const uploadedUrl = res?.url || (res as any)?.imageUrl;
      if (uploadedUrl) {
        onChange(uploadedUrl);
        toast.success(t('Image uploaded', 'ছবি সফলভাবে আপলোড হয়েছে'));
      } else {
        throw new Error(t('Upload did not return an image URL.', 'ছবি আপলোড সম্পন্ন হয়নি।'));
      }
    } catch (err: any) {
      const msg =
        err?.message ||
        t(
          'Image upload failed. Please try again with a smaller JPG or PNG file.',
          'ছবি আপলোড ব্যর্থ হয়েছে। অনুগ্রহ করে ছোট JPG বা PNG ছবি দিয়ে আবার চেষ্টা করুন।'
        );
      setUploadError(msg);
      toast.error(msg);
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  return (
    <div className="space-y-1.5">
      <label className="block text-[11px] font-bold text-[#1E293B]">{label}</label>
      <div className="flex flex-wrap items-center gap-2">
        {imageUrl ? (
          <div className="relative w-12 h-12 rounded-xl border border-[#C5CBD4] overflow-hidden bg-[#F6F4EF] shrink-0">
            <img src={imageUrl} alt={label} className="w-full h-full object-cover" />
            <button
              type="button"
              onClick={() => onChange('')}
              className="absolute top-0.5 right-0.5 w-6 h-6 bg-rose-700 text-white rounded-full flex items-center justify-center hover:bg-rose-800 cursor-pointer"
              title={t('Remove image', 'ছবি সরান')}
              aria-label={t('Remove image', 'ছবি সরান')}
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        ) : (
          <div className="w-12 h-12 rounded-xl border border-dashed border-[#C5CBD4] bg-[#F6F4EF] flex items-center justify-center text-[#64748B] shrink-0">
            <ImageIcon className="w-4 h-4" />
          </div>
        )}

        <input
          type="text"
          value={imageUrl || ''}
          onChange={(e) => {
            setUploadError(null);
            onChange(e.target.value);
          }}
          placeholder={
            placeholder || t('https://... or upload image', 'ছবির লিংক দিন অথবা আপলোড করুন')
          }
          className="flex-1 min-w-[140px] min-h-[44px] px-3 py-2 bg-[#F6F4EF] border border-[#C5CBD4] rounded-xl text-xs text-[#0F172A] font-mono"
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
          className="min-h-[44px] px-3.5 py-2 bg-[#EFECE6] hover:bg-[#E2DFD7] text-[#0F172A] border border-[#C5CBD4] rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer shrink-0 whitespace-nowrap disabled:opacity-50 transition-colors"
        >
          <Upload className="w-4 h-4" />
          <span>
            {uploading ? t('Uploading...', 'আপলোড হচ্ছে...') : t('Upload', 'আপলোড')}
          </span>
        </button>
      </div>
      {uploadError && (
        <p className="text-[11px] font-semibold text-rose-700 flex items-center gap-1.5 pt-0.5">
          <AlertCircle className="w-3.5 h-3.5 shrink-0" />
          <span>{uploadError}</span>
        </p>
      )}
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

const GRADIENT_DIRECTIONS: { value: GradientDirection; labelEn: string; labelBn: string }[] = [
  { value: 'to right', labelEn: 'Left → Right', labelBn: 'বাম → ডান' },
  { value: 'to bottom', labelEn: 'Top → Bottom', labelBn: 'উপর → নিচ' },
  { value: '135deg', labelEn: 'Diagonal ↘', labelBn: 'কোনাকুনি ↘' },
  { value: '45deg', labelEn: 'Diagonal ↗', labelBn: 'কোনাকুনি ↗' },
  { value: 'radial', labelEn: 'Radial Glow', labelBn: 'বৃত্তাকার আভা' },
];

export const SurfaceBackgroundEditor: React.FC<SurfaceBackgroundEditorProps> = ({
  title,
  surface,
  onChange,
  textColor,
  mutedTextColor,
  borderColor,
  onColorsChange,
  showBlurOption = true,
}) => {
  const { t } = useTailor();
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
    <div className="rounded-xl border border-[#DCE0E6] bg-[#FCFBF8] p-3.5 space-y-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-extrabold text-[#0F172A]">
          {title || t('Background & Surface Styling', 'ব্যাকগ্রাউন্ড ও রঙের স্টাইল')}
        </span>
        {onColorsChange && (
          <button
            type="button"
            onClick={applyAutoContrast}
            className="min-h-[38px] px-3 py-1.5 rounded-lg bg-[#EFECE6] hover:bg-[#E2DFD7] text-[#0F172A] border border-[#C5CBD4] text-[11px] font-bold flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors"
            title={t(
              'Automatically pick crisp dark or light text & border contrast for this background',
              'ব্যাকগ্রাউন্ড অনুযায়ী স্বয়ংক্রিয়ভাবে মানানসই লেখার রঙ বাছাই করুন'
            )}
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>{t('Auto Contrast', 'অটো কন্ট্রাস্ট')}</span>
          </button>
        )}
      </div>

      {/* Mode Switcher */}
      <div className="grid grid-cols-3 gap-1 p-1 bg-[#EFECE6] rounded-xl border border-[#DCE0E6]">
        {(
          [
            { id: 'solid', labelEn: 'Solid Color', labelBn: 'একক রঙ' },
            { id: 'gradient', labelEn: 'Gradient', labelBn: 'গ্রেডিয়েন্ট' },
            { id: 'image', labelEn: 'Image', labelBn: 'ছবি' },
          ] as const
        ).map((m) => (
          <button
            key={m.id}
            type="button"
            onClick={() => updateSurface({ mode: m.id })}
            className={`min-h-[40px] py-1.5 px-2 rounded-lg text-xs font-bold transition-all cursor-pointer whitespace-nowrap ${
              cfg.mode === m.id
                ? 'bg-[#1E293B] text-[#FCFBF8]'
                : 'text-[#334155] hover:text-[#0F172A]'
            }`}
          >
            {t(m.labelEn, m.labelBn)}
          </button>
        ))}
      </div>

      {cfg.mode === 'solid' && (
        <div className="space-y-2.5">
          <ColorPickerField
            label={t('Background Color', 'ব্যাকগ্রাউন্ড রঙ')}
            value={cfg.solidColor}
            onChange={(val) => updateSurface({ solidColor: val })}
          />
          <div>
            <span className="block text-[11px] font-semibold text-[#475569] mb-1.5">
              {t('Quick Palette Swatches', 'দ্রুত রঙের তালিকা')}
            </span>
            <div className="flex flex-wrap gap-2">
              {QUICK_SWATCHES.map((hex) => (
                <button
                  key={hex}
                  type="button"
                  onClick={() => updateSurface({ solidColor: hex })}
                  style={{ backgroundColor: hex }}
                  className={`w-8 h-8 rounded-lg border cursor-pointer transition-transform hover:scale-105 ${
                    cfg.solidColor.toUpperCase() === hex
                      ? 'ring-2 ring-[#1E293B] border-white'
                      : 'border-[#C5CBD4]'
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
              label={t('Start Color', 'শুরুর রঙ')}
              value={cfg.gradientFrom}
              onChange={(val) => updateSurface({ gradientFrom: val })}
            />
            <ColorPickerField
              label={t('Middle (Optional)', 'মাঝের রঙ')}
              value={cfg.gradientVia || cfg.gradientFrom}
              onChange={(val) => updateSurface({ gradientVia: val })}
            />
            <ColorPickerField
              label={t('End Color', 'শেষের রঙ')}
              value={cfg.gradientTo}
              onChange={(val) => updateSurface({ gradientTo: val })}
            />
          </div>

          <div className="flex flex-wrap items-end justify-between gap-2">
            <div className="flex-1 min-w-[160px]">
              <label className="block text-[11px] font-bold text-[#1E293B] mb-1">
                {t('Gradient Direction', 'গ্রেডিয়েন্টের দিক')}
              </label>
              <select
                value={cfg.gradientDirection}
                onChange={(e) =>
                  updateSurface({ gradientDirection: e.target.value as GradientDirection })
                }
                className="w-full min-h-[42px] px-2.5 py-2 bg-[#F6F4EF] border border-[#C5CBD4] rounded-xl text-xs font-semibold text-[#0F172A]"
              >
                {GRADIENT_DIRECTIONS.map((d) => (
                  <option key={d.value} value={d.value}>
                    {t(d.labelEn, d.labelBn)}
                  </option>
                ))}
              </select>
            </div>
            {cfg.gradientVia && (
              <button
                type="button"
                onClick={() => updateSurface({ gradientVia: '' })}
                className="min-h-[42px] px-3 py-2 bg-[#F6F4EF] border border-[#C5CBD4] rounded-xl text-[11px] font-bold text-[#1E293B] hover:bg-[#EFECE6] cursor-pointer whitespace-nowrap"
              >
                {t('2-Color Only', 'শুধু ২ রঙ')}
              </button>
            )}
          </div>
        </div>
      )}

      {cfg.mode === 'image' && (
        <div className="space-y-3">
          <ImageUploadControl
            label={t('Background Image (Upload or URL)', 'ব্যাকগ্রাউন্ড ছবি (আপলোড বা লিংক)')}
            imageUrl={cfg.imageUrl}
            onChange={(url) => updateSurface({ imageUrl: url })}
          />

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-[11px] font-bold text-[#1E293B] mb-1">
                {t('Image Fit', 'ছবির ফিট')}
              </label>
              <select
                value={cfg.imageSize}
                onChange={(e) =>
                  updateSurface({ imageSize: e.target.value as 'cover' | 'contain' })
                }
                className="w-full min-h-[42px] px-2.5 py-2 bg-[#F6F4EF] border border-[#C5CBD4] rounded-xl text-xs font-semibold text-[#0F172A]"
              >
                <option value="cover">{t('Cover (Fill)', 'সম্পূর্ণ জুড়ে (Cover)')}</option>
                <option value="contain">{t('Contain (Full Image)', 'পুরো ছবি (Contain)')}</option>
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-bold text-[#1E293B] mb-1">
                {t('Focal Position', 'ছবির অবস্থান')}
              </label>
              <select
                value={cfg.imagePosition}
                onChange={(e) =>
                  updateSurface({
                    imagePosition: e.target.value as 'center' | 'top' | 'bottom',
                  })
                }
                className="w-full min-h-[42px] px-2.5 py-2 bg-[#F6F4EF] border border-[#C5CBD4] rounded-xl text-xs font-semibold text-[#0F172A]"
              >
                <option value="center">{t('Center', 'মাঝখানে')}</option>
                <option value="top">{t('Top', 'উপরে')}</option>
                <option value="bottom">{t('Bottom', 'নিচে')}</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 items-center">
            <ColorPickerField
              label={t('Overlay Tint Color', 'ওভারলে ছায়ার রঙ')}
              value={cfg.overlayColor || '#0F172A'}
              onChange={(val) => updateSurface({ overlayColor: val })}
            />
            <div>
              <div className="flex items-center justify-between text-[11px] font-bold text-[#1E293B] mb-1">
                <span>{t('Overlay Opacity', 'ওভারলে গাঢ়তা')}</span>
                <span className="font-mono tabular-nums">{cfg.overlayOpacity ?? 65}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={95}
                step={5}
                value={cfg.overlayOpacity ?? 65}
                onChange={(e) => updateSurface({ overlayOpacity: Number(e.target.value) })}
                className="w-full h-8 accent-[#1E293B] cursor-pointer"
              />
            </div>
          </div>
        </div>
      )}

      {showBlurOption && (
        <label className="flex items-center gap-2.5 min-h-[40px] text-xs font-semibold text-[#1E293B] cursor-pointer pt-1">
          <input
            type="checkbox"
            checked={Boolean(cfg.backdropBlur)}
            onChange={(e) => updateSurface({ backdropBlur: e.target.checked })}
            className="w-4 h-4 rounded border-[#C5CBD4] accent-[#1E293B]"
          />
          <span>{t('Enable Frosted Backdrop Blur', 'গ্লাস ব্লার ইফেক্ট চালু করুন')}</span>
        </label>
      )}

      {onColorsChange && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-2.5 border-t border-[#DCE0E6]">
          {textColor !== undefined && (
            <ColorPickerField
              label={t('Primary Text', 'মূল লেখার রঙ')}
              value={textColor}
              onChange={(val) => onColorsChange({ textColor: val })}
            />
          )}
          {mutedTextColor !== undefined && (
            <ColorPickerField
              label={t('Subtitle Text', 'উপ-লেখার রঙ')}
              value={mutedTextColor}
              onChange={(val) => onColorsChange({ mutedTextColor: val })}
            />
          )}
          {borderColor !== undefined && (
            <ColorPickerField
              label={t('Border Color', 'বর্ডার রঙ')}
              value={borderColor}
              onChange={(val) => onColorsChange({ borderColor: val })}
            />
          )}
        </div>
      )}
    </div>
  );
};
