import React, { useEffect } from 'react';
import { useTailor } from '../context/TailorContext';
import {
  Camera,
  Upload,
  Check,
  X,
  Truck,
} from 'lucide-react';

interface UseMyClothesReferenceProps {
  onProceed?: () => void;
}

export const UseMyClothesReference: React.FC<UseMyClothesReferenceProps> = ({
  onProceed,
}) => {
  const {
    t,
    referenceClothDetails,
    updateReferenceClothDetails,
  } = useTailor();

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

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;

    Promise.all(
      files.map(
        (file) =>
          new Promise<string>((resolve, reject) => {
            const reader = new FileReader();
            reader.onloadend = () => resolve(String(reader.result || ''));
            reader.onerror = reject;
            reader.readAsDataURL(file);
          })
      )
    )
      .then((results) => {
        const valid = results.filter(Boolean);
        if (valid.length === 0) return;
        const updated = [...photosList, ...valid];
        updateReferenceClothDetails({
          samplePhotoUrl: updated[0],
          samplePhotos: updated,
        });
      })
      .catch((err) => {
        console.error('Failed to read sample photo:', err);
      });

    e.target.value = '';
  };

  const handleRemovePhoto = (indexToRemove: number) => {
    const updated = photosList.filter((_, idx) => idx !== indexToRemove);
    updateReferenceClothDetails({
      samplePhotos: updated,
      samplePhotoUrl: updated[0] || '',
    });
  };

  return (
    <div className="bg-cream-50 rounded-2xl border border-cream-300 p-5 sm:p-7 shadow-xs space-y-6 animate-fadeIn">
      {/* Header Banner */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 p-4 rounded-xl bg-purple-950 text-cream-50 shadow-md">
        <div className="flex items-center gap-3">
          <div className="w-12 h-12 rounded-xl bg-cream-50 text-[#0F172A] border border-cream-300 flex items-center justify-center shrink-0 shadow-xs">
            <Truck className="w-6 h-6 text-[#0F172A] stroke-[2.25]" />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-[10px] font-bold text-[#0F172A] bg-cream-50 border border-cream-300 px-2.5 py-0.5 rounded-full uppercase tracking-wider shadow-2xs">
                {t('Sample Pickup', 'স্যাম্পল পিকআপ')}
              </span>
              <span className="text-[10px] font-mono font-bold text-white bg-slate-800 px-2 py-0.5 rounded border border-slate-600">
                {referenceClothDetails.tagNumber || 'SMP-TAG'}
              </span>
            </div>
            <h3 className="text-base sm:text-lg font-bold font-serif-title text-white mt-1">
              {t('Sample Pickup & Photo Upload', 'স্যাম্পল পিকআপ ও ছবি আপলোড')}
            </h3>
            <p className="text-xs text-slate-100 leading-relaxed mt-0.5 max-w-xl">
              {t(
                'Upload pictures of the sample item you will hand over to our pickup person. You can enter your pickup location and schedule in the next step.',
                'রাইডারের হাতে যে স্যাম্পলটি দেবেন সেটির ছবি আপলোড করুন। পরবর্তী ধাপে পিকআপের ঠিকানা ও সময় দিতে পারবেন।'
              )}
            </p>
          </div>
        </div>
      </div>

      {/* SECTION 1: SAMPLE PHOTO UPLOAD FOR PICKUP RIDER */}
      <div className="space-y-4">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <h4 className="text-sm font-bold text-purple-950 flex items-center gap-2">
            <Camera className="w-4 h-4 text-[#0F172A]" />
            <span>
              {t(
                '1. Upload Pictures of the Sample for the Pickup Person',
                '১. পিকআপ রাইডারকে দেওয়ার জন্য স্যাম্পলের ছবি আপলোড করুন'
              )}
            </span>
          </h4>
          <span className="text-[11px] text-purple-950/70 font-medium">
            {photosList.length > 0
              ? t(`${photosList.length} photo(s) attached`, `${photosList.length}টি ছবি যুক্ত হয়েছে`)
              : t('Helps our pickup person verify the item', 'সংগ্রহের সময় রাইডার সহজেই মিলিয়ে নিতে পারবেন')}
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {/* Upload Dropzone */}
          <div className="border-2 border-dashed border-cream-300 hover:border-purple-800 bg-cream-100/60 hover:bg-cream-200/50 rounded-2xl p-5 text-center transition-colors flex flex-col items-center justify-center relative group min-h-[160px]">
            <input
              type="file"
              accept="image/*"
              multiple
              onChange={handleFileUpload}
              className="absolute inset-0 opacity-0 cursor-pointer w-full h-full z-10"
              title={t('Upload sample pictures', 'স্যাম্পলের ছবি দিন')}
            />
            <div className="w-12 h-12 rounded-2xl bg-cream-50 text-[#0F172A] border border-cream-300 flex items-center justify-center mb-2 shadow-xs group-hover:scale-105 transition-transform">
              <Upload className="w-6 h-6 text-[#0F172A] stroke-[2.25]" />
            </div>
            <p className="text-xs font-bold text-purple-950">
              {t('Click or drag & drop sample picture(s) here', 'স্যাম্পলের ছবি আপলোড করতে ক্লিক করুন বা টেনে আনুন')}
            </p>
            <p className="text-[11px] text-purple-950/65 mt-1">
              {t(
                'PNG, JPG or WebP — upload one or more photos of the sample you will give to the rider.',
                'PNG, JPG বা WebP — রাইডারকে যে স্যাম্পলটি দেবেন তার এক বা একাধিক ছবি যুক্ত করুন।'
              )}
            </p>
          </div>

          {/* Photos Preview Gallery */}
          <div className="space-y-2">
            <span className="text-xs font-bold text-purple-950 block">
              {t('Uploaded Sample Pictures:', 'আপলোডকৃত স্যাম্পল ছবিসমূহ:')}
            </span>

            {photosList.length === 0 ? (
              <div className="p-6 rounded-2xl bg-cream-100 border border-cream-300 text-center text-xs text-purple-950/70 min-h-[135px] flex flex-col items-center justify-center">
                <Camera className="w-7 h-7 text-slate-500 mb-2 stroke-[1.75]" />
                <span>
                  {t(
                    'No sample photos uploaded yet. Upload pictures of the sample you will hand over to the pickup person.',
                    'এখনও কোনো স্যাম্পল ছবি আপলোড করা হয়নি। রাইডারকে দেওয়ার জন্য স্যাম্পলের ছবি যুক্ত করুন।'
                  )}
                </span>
              </div>
            ) : (
              <div className="grid grid-cols-3 gap-2">
                {photosList.map((url, idx) => (
                  <div
                    key={idx}
                    className="relative rounded-xl overflow-hidden border border-cream-300 bg-cream-100 group aspect-4/3"
                  >
                    <img
                      src={url}
                      alt={`Sample for Pickup ${idx + 1}`}
                      className="w-full h-full object-cover"
                    />
                    <button
                      type="button"
                      onClick={() => handleRemovePhoto(idx)}
                      className="absolute top-1 right-1 p-1 rounded-full bg-purple-950/80 hover:bg-rose-700 text-cream-50 transition-colors shadow-xs z-20 cursor-pointer"
                      title={t('Remove photo', 'ছবি মুছুন')}
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                    <span className="absolute bottom-1 left-1 px-1.5 py-0.5 rounded bg-purple-950/80 text-[9px] font-bold text-cream-50">
                      #{idx + 1}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {onProceed && (
        <div className="pt-2 flex justify-end">
          <button
            type="button"
            onClick={onProceed}
            className="px-6 py-3 text-xs font-bold rounded-xl shadow-xs transition-all flex items-center gap-2 whitespace-nowrap bg-[#2C3A52] hover:bg-[#1F2A3D] text-[#FCFBF8] cursor-pointer"
          >
            <span>{t('Confirm & Continue to Fabric & Pickup', 'কনফার্ম করে কাপড় ও পিকআপে যান')}</span>
            <Check className="w-4 h-4" />
          </button>
        </div>
      )}
    </div>
  );
};
