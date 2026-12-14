import React, { useEffect, useState } from 'react';
import { useTailor } from '../context/TailorContext';
import { toBengaliNumerals } from '../utils/currency';
import { toast } from 'sonner';
import {
  Camera,
  Upload,
  Check,
  X,
  Truck,
  Sliders,
  FileText,
} from 'lucide-react';

interface UseMyClothesReferenceProps {
  onProceed?: () => void;
}

const MAX_SAMPLE_PHOTOS = 6;
const MAX_IMAGE_DIMENSION = 1200;
const JPEG_QUALITY = 0.78;

function compressImageFile(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Failed to read file'));
    reader.onload = () => {
      const dataUrl = String(reader.result || '');
      if (!dataUrl) {
        reject(new Error('Empty image data'));
        return;
      }

      const img = new Image();
      img.onload = () => {
        try {
          let { width, height } = img;
          if (width > MAX_IMAGE_DIMENSION || height > MAX_IMAGE_DIMENSION) {
            if (width >= height) {
              height = Math.round((height * MAX_IMAGE_DIMENSION) / width);
              width = MAX_IMAGE_DIMENSION;
            } else {
              width = Math.round((width * MAX_IMAGE_DIMENSION) / height);
              height = MAX_IMAGE_DIMENSION;
            }
          }
          const canvas = document.createElement('canvas');
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            resolve(dataUrl);
            return;
          }
          ctx.drawImage(img, 0, 0, width, height);
          const compressed = canvas.toDataURL('image/jpeg', JPEG_QUALITY);
          resolve(compressed || dataUrl);
        } catch {
          resolve(dataUrl);
        }
      };
      img.onerror = () => resolve(dataUrl);
      img.src = dataUrl;
    };
    reader.readAsDataURL(file);
  });
}

export const UseMyClothesReference: React.FC<UseMyClothesReferenceProps> = () => {
  const {
    t,
    lang,
    referenceClothDetails,
    updateReferenceClothDetails,
  } = useTailor();

  const [isCompressing, setIsCompressing] = useState(false);
  const fmtNum = (val: number | string) => (lang === 'bn' ? toBengaliNumerals(val) : String(val));

  // Ensure Sample Pickup is always in physical runner pickup mode
  useEffect(() => {
    if (
      referenceClothDetails.pickupMode === 'photo_only' ||
      referenceClothDetails.usePhotoAndDimensionsOnly
    ) {
      updateReferenceClothDetails({
        pickupMode: 'runner_pickup',
        usePhotoAndDimensionsOnly: false,
      });
    }
  }, [referenceClothDetails.pickupMode, referenceClothDetails.usePhotoAndDimensionsOnly, updateReferenceClothDetails]);

  const photosList =
    referenceClothDetails.samplePhotos && referenceClothDetails.samplePhotos.length > 0
      ? referenceClothDetails.samplePhotos
      : referenceClothDetails.samplePhotoUrl
      ? [referenceClothDetails.samplePhotoUrl]
      : [];

  const currentFitPref = referenceClothDetails.fitPreference || 'exact_sample';

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const allFiles = Array.from(e.target.files || []);
    e.target.value = '';
    if (allFiles.length === 0) return;

    const imageFiles = allFiles.filter((f) => f.type.startsWith('image/'));
    if (imageFiles.length === 0) {
      toast.error(t('Please select valid image files (JPG, PNG, or WebP).', 'অনুগ্রহ করে সঠিক ছবির ফাইল (JPG, PNG বা WebP) নির্বাচন করুন।'));
      return;
    }

    const remainingSlots = MAX_SAMPLE_PHOTOS - photosList.length;
    if (remainingSlots <= 0) {
      toast.error(
        t(
          `Maximum ${MAX_SAMPLE_PHOTOS} sample photos allowed.`,
          `সর্বোচ্চ ${fmtNum(MAX_SAMPLE_PHOTOS)}টি স্যাম্পল ছবি আপলোড করা যাবে।`
        )
      );
      return;
    }

    const filesToProcess = imageFiles.slice(0, remainingSlots);
    if (imageFiles.length > remainingSlots) {
      toast.info(
        t(
          `Only the first ${remainingSlots} photo(s) were added (max ${MAX_SAMPLE_PHOTOS}).`,
          `সর্বোচ্চ ${fmtNum(MAX_SAMPLE_PHOTOS)}টি ছবির সীমা থাকায় প্রথম ${fmtNum(remainingSlots)}টি ছবি যুক্ত হয়েছে।`
        )
      );
    }

    setIsCompressing(true);
    try {
      const results = await Promise.all(
        filesToProcess.map((file) => compressImageFile(file).catch(() => ''))
      );
      const valid = results.filter(Boolean);
      if (valid.length === 0) {
        toast.error(t('Could not process selected photo(s).', 'ছবিটি প্রসেস করা যায়নি।'));
        return;
      }
      const updated = [...photosList, ...valid];
      updateReferenceClothDetails({
        samplePhotoUrl: updated[0],
        samplePhotos: updated,
      });
    } finally {
      setIsCompressing(false);
    }
  };

  const handleRemovePhoto = (indexToRemove: number) => {
    const updated = photosList.filter((_, idx) => idx !== indexToRemove);
    updateReferenceClothDetails({
      samplePhotos: updated,
      samplePhotoUrl: updated[0] || '',
    });
  };

  const fitOptions: {
    id: 'exact_sample' | 'slightly_looser' | 'slightly_slimmer';
    labelEn: string;
    labelBn: string;
    descEn: string;
    descBn: string;
  }[] = [
    {
      id: 'exact_sample',
      labelEn: 'Exact Same Fit',
      labelBn: 'হুবহু স্যাম্পলের মতো',
      descEn: 'Match every dimension exactly',
      descBn: 'স্যাম্পলের প্রতিটি মাপ হুবহু রাখুন',
    },
    {
      id: 'slightly_looser',
      labelEn: 'Slightly Looser',
      labelBn: 'সামান্য ঢিলা',
      descEn: '+0.5" to +1" extra comfort ease',
      descBn: '০.৫ থেকে ১ ইঞ্চি বাড়তি আরাম',
    },
    {
      id: 'slightly_slimmer',
      labelEn: 'Slightly Fitted',
      labelBn: 'সামান্য ফিটিং',
      descEn: 'Cleaner, closer tailored shape',
      descBn: 'হালকা চাপা ও স্মার্ট ফিটিং',
    },
  ];

  return (
    <div className="bg-[#FCFBF8] rounded-2xl border border-[#DCE0E6] p-4 sm:p-6 shadow-xs space-y-5 animate-fadeIn">
      {/* Header Banner */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 p-4 rounded-xl bg-[#2C3A52] text-[#FCFBF8]">
        <div className="flex items-start sm:items-center gap-3">
          <div className="w-11 h-11 rounded-xl bg-[#FCFBF8] text-[#1E2530] border border-[#C5CBD4] flex items-center justify-center shrink-0">
            <Truck className="w-5 h-5 text-[#2C3A52] stroke-[2.25]" />
          </div>
          <div>
            <div className="flex items-center gap-2 text-[11px] text-[#D6DEE8] font-medium">
              <span>{t('Sample Pickup', 'স্যাম্পল পিকআপ')}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums font-bold text-white">
                {referenceClothDetails.tagNumber || 'SMP-TAG'}
              </span>
            </div>
            <h3 className="text-base sm:text-lg font-bold font-serif-title text-white mt-0.5 leading-snug">
              {t('Send a Well-Fitting Sample Garment', 'মাপের জন্য পছন্দের পোশাক স্যাম্পল পাঠান')}
            </h3>
            <p className="text-xs text-[#D6DEE8] leading-relaxed mt-0.5 max-w-xl">
              {t(
                'Upload optional photos for our rider to verify at pickup. You will confirm the pickup address and slot in the next step.',
                'রাইডার যাতে সহজেই মিলিয়ে নিতে পারেন সেজন্য স্যাম্পলের ছবি যুক্ত করতে পারেন। পরবর্তী ধাপে পিকআপের ঠিকানা ও সময় ঠিক করবেন।'
              )}
            </p>
          </div>
        </div>
      </div>

      {/* SECTION 1: SAMPLE FIT PREFERENCE */}
      <div className="p-3.5 sm:p-4 bg-[#F6F4EF] rounded-xl border border-[#DCE0E6] space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <h4 className="text-xs sm:text-sm font-bold text-[#1E2530] flex items-center gap-1.5">
            <Sliders className="w-4 h-4 text-[#2C3A52] shrink-0" />
            <span>{t('1. How should we tailor compared to your sample?', '১. স্যাম্পলের তুলনায় ফিটিং কেমন চান?')}</span>
          </h4>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          {fitOptions.map((opt) => {
            const isSelected = currentFitPref === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => updateReferenceClothDetails({ fitPreference: opt.id })}
                className={`p-3 rounded-xl border text-left transition-all cursor-pointer min-h-[48px] flex items-start justify-between gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2C3A52]/30 ${
                  isSelected
                    ? 'bg-[#2C3A52] text-[#FCFBF8] border-[#2C3A52] shadow-2xs'
                    : 'bg-[#FCFBF8] text-[#1E2530] border-[#C5CBD4] hover:bg-[#EFECE6]'
                }`}
              >
                <div className="min-w-0">
                  <span className="block text-xs font-bold leading-snug">
                    {t(opt.labelEn, opt.labelBn)}
                  </span>
                  <span className={`block text-[11px] mt-0.5 leading-snug ${isSelected ? 'text-[#D6DEE8]' : 'text-[#434C5E]'}`}>
                    {t(opt.descEn, opt.descBn)}
                  </span>
                </div>
                {isSelected && <Check className="w-4 h-4 text-[#FCFBF8] shrink-0 mt-0.5" />}
              </button>
            );
          })}
        </div>

        {/* Specific Sample Adjustment Notes */}
        <div className="pt-1">
          <label className="text-xs font-bold text-[#1E2530] flex items-center gap-1.5 mb-1">
            <FileText className="w-3.5 h-3.5 text-[#2C3A52]" />
            <span>{t('Adjustment Notes for Master Tailor (Optional)', 'দর্জির জন্য পরিবর্তনের নোট (ঐচ্ছিক)')}</span>
          </label>
          <textarea
            rows={2}
            value={referenceClothDetails.adjustmentNotes || ''}
            onChange={(e) => updateReferenceClothDetails({ adjustmentNotes: e.target.value })}
            placeholder={t(
              'e.g. Make length 1 inch longer than sample, keep sleeves slightly looser',
              'যেমন: স্যাম্পলের চেয়ে ঝুল ১ ইঞ্চি বড় রাখবেন, হাতা আধ ইঞ্চি ঢিলা করবেন'
            )}
            className="w-full px-3 py-2 rounded-xl border border-[#C5CBD4] bg-[#FCFBF8] text-xs text-[#1E2530] placeholder:text-[#6E7787] focus:outline-none focus:ring-2 focus:ring-[#2C3A52]/20 focus:border-[#2C3A52] resize-none"
          />
        </div>
      </div>

      {/* SECTION 2: SAMPLE PHOTO UPLOAD FOR PICKUP RIDER */}
      <div className="space-y-3">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <h4 className="text-xs sm:text-sm font-bold text-[#1E2530] flex items-center gap-1.5">
            <Camera className="w-4 h-4 text-[#2C3A52] shrink-0" />
            <span>
              {t(
                '2. Upload Sample Photo(s) for Pickup Verification (Optional)',
                '২. রাইডারের যাচাইয়ের জন্য স্যাম্পলের ছবি (ঐচ্ছিক)'
              )}
            </span>
          </h4>
          <span className="text-[11px] text-[#434C5E] font-medium font-mono tabular-nums">
            {photosList.length > 0
              ? t(
                  `${photosList.length}/${MAX_SAMPLE_PHOTOS} photo(s) attached`,
                  `${fmtNum(photosList.length)}/${fmtNum(MAX_SAMPLE_PHOTOS)}টি ছবি যুক্ত হয়েছে`
                )
              : t(`Up to ${MAX_SAMPLE_PHOTOS} photos`, `সর্বোচ্চ ${fmtNum(MAX_SAMPLE_PHOTOS)}টি ছবি`)}
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          {/* Upload Dropzone */}
          <div className="border-2 border-dashed border-[#C5CBD4] hover:border-[#2C3A52] bg-[#F6F4EF] hover:bg-[#EFECE6]/70 rounded-xl p-4 text-center transition-colors flex flex-col items-center justify-center relative group min-h-[148px]">
            <input
              type="file"
              accept="image/*"
              multiple
              disabled={isCompressing || photosList.length >= MAX_SAMPLE_PHOTOS}
              onChange={handleFileUpload}
              className="absolute inset-0 opacity-0 cursor-pointer w-full h-full z-10 disabled:cursor-not-allowed"
              aria-label={t('Upload sample pictures', 'স্যাম্পলের ছবি দিন')}
            />
            <div className="w-11 h-11 rounded-xl bg-[#FCFBF8] text-[#2C3A52] border border-[#C5CBD4] flex items-center justify-center mb-2 group-hover:scale-105 transition-transform">
              <Upload className="w-5 h-5 text-[#2C3A52]" />
            </div>
            <p className="text-xs font-bold text-[#1E2530]">
              {isCompressing
                ? t('Optimizing photo(s)...', 'ছবি অপ্টিমাইজ হচ্ছে...')
                : photosList.length >= MAX_SAMPLE_PHOTOS
                ? t('Maximum photo limit reached', 'সর্বোচ্চ ছবির সীমা পূর্ণ হয়েছে')
                : t('Tap to upload or drag sample photo(s)', 'স্যাম্পলের ছবি দিতে ট্যাপ করুন বা টেনে আনুন')}
            </p>
            <p className="text-[11px] text-[#434C5E] mt-1">
              {t(
                'JPG, PNG or WebP — auto-optimized for fast mobile upload.',
                'JPG, PNG বা WebP — মোবাইলের জন্য স্বয়ংক্রিয়ভাবে অপ্টিমাইজ হবে।'
              )}
            </p>
          </div>

          {/* Photos Preview Gallery */}
          <div className="space-y-2">
            <span className="text-xs font-bold text-[#1E2530] block">
              {t('Uploaded Sample Pictures:', 'আপলোডকৃত স্যাম্পল ছবি:')}
            </span>

            {photosList.length === 0 ? (
              <div className="p-5 rounded-xl bg-[#F6F4EF] border border-[#DCE0E6] text-center text-xs text-[#434C5E] min-h-[122px] flex flex-col items-center justify-center">
                <Camera className="w-6 h-6 text-[#6E7787] mb-1.5 stroke-[1.75]" />
                <span>
                  {t(
                    'No sample photos added yet. Attaching a photo helps the pickup rider confirm the exact item.',
                    'এখনও কোনো ছবি যুক্ত হয়নি। ছবি দিলে রাইডার স্যাম্পলটি সহজেই মিলিয়ে নিতে পারবেন।'
                  )}
                </span>
              </div>
            ) : (
              <div className="grid grid-cols-3 gap-2">
                {photosList.map((url, idx) => (
                  <div
                    key={idx}
                    className="relative rounded-xl overflow-hidden border border-[#C5CBD4] bg-[#EFECE6] group aspect-4/3"
                  >
                    <img
                      src={url}
                      alt={t(`Sample for Pickup ${idx + 1}`, `স্যাম্পল ছবি ${fmtNum(idx + 1)}`)}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                    <button
                      type="button"
                      onClick={() => handleRemovePhoto(idx)}
                      className="absolute top-1 right-1 p-1.5 rounded-full bg-[#1E2530]/85 hover:bg-[#B91C1C] text-white transition-colors z-20 cursor-pointer"
                      aria-label={t('Remove photo', 'ছবি মুছুন')}
                    >
                      <X className="w-3 h-3" />
                    </button>
                    <span className="absolute bottom-1 left-1 px-1.5 py-0.5 rounded bg-[#1E2530]/80 text-[10px] font-mono tabular-nums font-bold text-white">
                      #{fmtNum(idx + 1)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
