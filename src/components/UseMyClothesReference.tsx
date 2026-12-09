import React, { useEffect, useState } from 'react';
import { useTailor } from '../context/TailorContext';
import {
  Camera,
  Upload,
  Check,
  X,
  Truck,
  MapPin,
  User,
  Phone,
  Calendar,
  Clock,
  Home,
} from 'lucide-react';
import { getDistrictById, getThanasForDistrict } from '../data/bangladeshGeo';
import {
  findMatchingFreePickupZone,
  isFreePickupEligibleZone,
  resolveConfiguredFreePickupZones,
} from '../utils/geoDistance';
import { FreePickupZone, SamplePickupAddress } from '../types/tailor';
import { formatBDPhoneInput, normalizeBDPhone, bdPhoneRegex } from '../utils/validation';

interface UseMyClothesReferenceProps {
  onProceed?: () => void;
  validationAttempt?: number;
}

export const UseMyClothesReference: React.FC<UseMyClothesReferenceProps> = ({
  onProceed,
  validationAttempt = 0,
}) => {
  const {
    t,
    referenceClothDetails,
    updateReferenceClothDetails,
    shopSettings,
    pickupAddress,
    updatePickupAddress,
  } = useTailor();

  const [showPickupErrors, setShowPickupErrors] = useState(false);

  useEffect(() => {
    if (validationAttempt > 0) {
      setShowPickupErrors(true);
    }
  }, [validationAttempt]);

  // Ensure Sample Pickup is always in physical runner pickup mode (no photo-only reference fallback)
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
  }, [referenceClothDetails.pickupMode, referenceClothDetails.usePhotoAndDimensionsOnly]);

  const enabledFreeZones = resolveConfiguredFreePickupZones(shopSettings?.freePickupZones).filter(
    isFreePickupEligibleZone
  );

  const useAsDefaultDelivery = referenceClothDetails.useAsDefaultDelivery !== false;

  const defaultTomorrow = new Date(Date.now() + 86400000).toISOString().split('T')[0];
  const todayIso = new Date().toISOString().split('T')[0];

  const sampleAddr: SamplePickupAddress = {
    fullName:
      referenceClothDetails.samplePickupAddress?.fullName ??
      (useAsDefaultDelivery ? pickupAddress.fullName || '' : ''),
    phone:
      referenceClothDetails.samplePickupAddress?.phone ??
      (useAsDefaultDelivery ? pickupAddress.phone || '' : ''),
    division: referenceClothDetails.samplePickupAddress?.division || 'Chattogram',
    district: referenceClothDetails.samplePickupAddress?.district || 'chattogram',
    thana: referenceClothDetails.samplePickupAddress?.thana || 'oxygen_bayazid',
    area: referenceClothDetails.samplePickupAddress?.area || '',
    freePickupZoneId:
      referenceClothDetails.samplePickupAddress?.freePickupZoneId ??
      referenceClothDetails.selectedPickupZoneId,
    streetAddress:
      referenceClothDetails.samplePickupAddress?.streetAddress ??
      (useAsDefaultDelivery ? pickupAddress.streetAddress || '' : ''),
    apartmentFloor:
      referenceClothDetails.samplePickupAddress?.apartmentFloor ??
      (useAsDefaultDelivery ? pickupAddress.apartmentFloor || '' : ''),
    pickupDate:
      referenceClothDetails.samplePickupAddress?.pickupDate ||
      pickupAddress.pickupDate ||
      defaultTomorrow,
    pickupSlot:
      referenceClothDetails.samplePickupAddress?.pickupSlot ||
      pickupAddress.pickupSlot ||
      'morning',
    customerLat: referenceClothDetails.samplePickupAddress?.customerLat,
    customerLng: referenceClothDetails.samplePickupAddress?.customerLng,
    distanceFromShopKm: referenceClothDetails.samplePickupAddress?.distanceFromShopKm,
  };

  const selectedFreeZone = findMatchingFreePickupZone(shopSettings?.freePickupZones, {
    selectedPickupZoneId: referenceClothDetails.selectedPickupZoneId,
    freePickupZoneId: sampleAddr.freePickupZoneId,
  });

  const phoneClean = normalizeBDPhone(sampleAddr.phone).replace(/\s|-/g, '');
  const isPhoneValid = bdPhoneRegex.test(phoneClean);

  const updateSamplePickupFields = (
    patch: Partial<SamplePickupAddress>,
    extraRefPatch?: Partial<typeof referenceClothDetails>,
    forceSyncDelivery?: boolean
  ) => {
    const nextSampleAddr: SamplePickupAddress = {
      ...sampleAddr,
      ...patch,
    };

    updateReferenceClothDetails({
      ...extraRefPatch,
      pickupMode: 'runner_pickup',
      usePhotoAndDimensionsOnly: false,
      samplePickupAddress: nextSampleAddr,
    });

    const shouldSyncDelivery = forceSyncDelivery ?? useAsDefaultDelivery;
    if (shouldSyncDelivery) {
      const zoneId = nextSampleAddr.freePickupZoneId;
      updatePickupAddress({
        fullName: nextSampleAddr.fullName,
        phone: nextSampleAddr.phone,
        division: nextSampleAddr.division,
        district: nextSampleAddr.district,
        thana: nextSampleAddr.thana,
        area: nextSampleAddr.area,
        freePickupZoneId: zoneId,
        oxygenZoneId: nextSampleAddr.district === 'chattogram' ? zoneId : undefined,
        streetAddress: nextSampleAddr.streetAddress,
        apartmentFloor: nextSampleAddr.apartmentFloor || '',
        pickupDate: nextSampleAddr.pickupDate,
        pickupSlot: nextSampleAddr.pickupSlot,
        ...(typeof nextSampleAddr.customerLat === 'number'
          ? { customerLat: nextSampleAddr.customerLat }
          : {}),
        ...(typeof nextSampleAddr.customerLng === 'number'
          ? { customerLng: nextSampleAddr.customerLng }
          : {}),
        ...(typeof nextSampleAddr.distanceFromShopKm === 'number'
          ? { distanceFromShopKm: nextSampleAddr.distanceFromShopKm }
          : {}),
      });
    }
  };

  const handleToggleDefaultDelivery = (checked: boolean) => {
    if (checked) {
      updateSamplePickupFields({}, { useAsDefaultDelivery: true }, true);
    } else {
      updateReferenceClothDetails({
        useAsDefaultDelivery: false,
        pickupMode: 'runner_pickup',
        usePhotoAndDimensionsOnly: false,
        samplePickupAddress: sampleAddr,
      });
      updatePickupAddress({
        area: '',
        thana: '',
        streetAddress: '',
        apartmentFloor: '',
        freePickupZoneId: undefined,
        oxygenZoneId: undefined,
        customerLat: undefined,
        customerLng: undefined,
        distanceFromShopKm: undefined,
      });
    }
  };

  const handleSelectFreePickupZone = (zoneId: string) => {
    if (!zoneId) {
      updateSamplePickupFields(
        {
          area: '',
          freePickupZoneId: undefined,
          customerLat: undefined,
          customerLng: undefined,
          distanceFromShopKm: undefined,
        },
        {
          selectedPickupZoneId: undefined,
          selectedPickupZoneName: undefined,
          selectedPickupZoneNameBn: undefined,
        }
      );
      return;
    }

    const zone: FreePickupZone | undefined = enabledFreeZones.find((z) => z.id === zoneId);
    if (!zone) return;

    const districtObj = getDistrictById(zone.districtId);
    const thanaObj = getThanasForDistrict(zone.districtId).find((th) => th.id === zone.thanaId);

    updateSamplePickupFields(
      {
        division: districtObj?.divisionEn || 'Chattogram',
        district: zone.districtId || 'chattogram',
        thana: zone.thanaId || thanaObj?.id || '',
        area: zone.nameEn,
        freePickupZoneId: zone.id,
        customerLat: zone.lat,
        customerLng: zone.lng,
        distanceFromShopKm: zone.approxDistanceKm,
      },
      {
        pickupMode: 'runner_pickup',
        usePhotoAndDimensionsOnly: false,
        selectedPickupZoneId: zone.id,
        selectedPickupZoneName: zone.nameEn,
        selectedPickupZoneNameBn: zone.nameBn,
      }
    );
  };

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
                'Upload pictures of the sample item you will hand over to our pickup person, then confirm your free doorstep pickup details below.',
                'রাইডারের হাতে যে স্যাম্পলটি দেবেন সেটির ছবি আপলোড করুন এবং নিচে আপনার ফ্রি পিকআপ ঠিকানা ও সময় নির্ধারণ করুন।'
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

      {/* SECTION 2: FREE SAMPLE PICKUP LOCATION & DOORSTEP DETAILS */}
      <div
        id="sample-pickup-zone-selector"
        className={`p-4 rounded-xl border space-y-4 ${
          selectedFreeZone
            ? 'bg-emerald-50/90 border-emerald-300'
            : 'bg-cream-100/70 border-amber-300'
        }`}
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-start gap-2">
            <MapPin
              className={`w-4 h-4 shrink-0 mt-0.5 ${
                selectedFreeZone ? 'text-emerald-700' : 'text-purple-900'
              }`}
            />
            <div>
              <h5 className="text-xs font-bold text-purple-950">
                {t(
                  '2. Sample Pickup Location & Doorstep Details (Free Zone · ৳0)',
                  '২. স্যাম্পল পিকআপ ও ডোরস্টেপ ঠিকানার তথ্য (ফ্রি এরিয়া · ৳০)'
                )}
                <span className="text-rose-700 ml-1">*</span>
              </h5>
              <p className="text-[11px] text-purple-950/75 mt-0.5">
                {t(
                  'Select an eligible free area and enter your exact doorstep details for our pickup person.',
                  'আপনার নির্ধারিত ফ্রি এলাকা বেছে নিয়ে রাইডার পিকআপের জন্য সম্পূর্ণ বাসার ঠিকানা ও সময় লিখুন।'
                )}
              </p>
            </div>
          </div>
          <span className="text-[11px] font-mono font-bold text-emerald-800 bg-white border border-emerald-200 px-2.5 py-1 rounded-lg self-start sm:self-auto shrink-0">
            {enabledFreeZones.length} {t('Free Areas', 'টি ফ্রি এলাকা')}
          </span>
        </div>

        {enabledFreeZones.length === 0 ? (
          <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-950">
            {t(
              'No free pickup areas are currently enabled in atelier settings. Please contact support or choose manual sizing above.',
              'এই মুহূর্তে কোনো ফ্রি পিকআপ এলাকা চালু নেই। অনুগ্রহ করে সাপোর্টে যোগাযোগ করুন অথবা উপরের অন্য মাপ পদ্ধতি নির্বাচন করুন।'
            )}
          </div>
        ) : (
          <>
            <div className="space-y-2.5">
              <div>
                <label className="text-[11px] font-bold text-purple-950 block mb-1">
                  {t('Free Pickup & Delivery Area', 'ফ্রি পিকআপ ও ডেলিভারি এলাকা')}{' '}
                  <span className="text-rose-700">*</span>
                </label>
                <select
                  aria-label={t(
                    'Select Free Pickup & Delivery Location',
                    'ফ্রি পিকআপ ও ডেলিভারি এলাকা বেছে নিন'
                  )}
                  value={selectedFreeZone?.id || ''}
                  onChange={(e) => handleSelectFreePickupZone(e.target.value)}
                  className={`w-full p-2.5 text-xs rounded-xl border bg-white text-purple-950 font-semibold focus:outline-none focus:ring-2 focus:ring-purple-950/25 focus:border-purple-950 cursor-pointer ${
                    showPickupErrors && !selectedFreeZone
                      ? 'border-rose-500 ring-1 ring-rose-500/30'
                      : 'border-cream-300'
                  }`}
                >
                  <option value="">
                    {t(
                      '-- Select your Free Pickup & Delivery area --',
                      '-- আপনার ফ্রি পিকআপ ও ডেলিভারি এলাকা বেছে নিন --'
                    )}
                  </option>
                  {enabledFreeZones.map((zone) => {
                    const distObj = getDistrictById(zone.districtId);
                    return (
                      <option key={zone.id} value={zone.id}>
                        {t(zone.nameEn, zone.nameBn)} ({distObj?.nameEn || zone.districtId}
                        {typeof zone.approxDistanceKm === 'number'
                          ? `, ~${zone.approxDistanceKm.toFixed(1)} km`
                          : ''}
                        ) — ৳0 Free
                      </option>
                    );
                  })}
                </select>
                {showPickupErrors && !selectedFreeZone && (
                  <p className="text-[11px] font-semibold text-rose-700 mt-1">
                    {t(
                      'Please select a Free Pickup & Delivery area above.',
                      'অনুগ্রহ করে উপরের তালিকা থেকে একটি ফ্রি এলাকা নির্বাচন করুন।'
                    )}
                  </p>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                {enabledFreeZones.map((zone) => {
                  const isSelected = selectedFreeZone?.id === zone.id;
                  const distObj = getDistrictById(zone.districtId);
                  return (
                    <button
                      key={zone.id}
                      type="button"
                      onClick={() => handleSelectFreePickupZone(zone.id)}
                      className={`min-h-[44px] p-2.5 rounded-xl border text-left transition-all cursor-pointer flex items-center justify-between gap-2 ${
                        isSelected
                          ? 'bg-emerald-800 text-white border-emerald-900 shadow-xs'
                          : 'bg-white text-purple-950 border-cream-300 hover:border-emerald-500 hover:bg-emerald-50/40'
                      }`}
                    >
                      <div className="min-w-0">
                        <span className="block text-xs font-bold truncate">
                          {t(zone.nameEn, zone.nameBn)}
                        </span>
                        <span
                          className={`block text-[10px] truncate ${
                            isSelected ? 'text-emerald-100' : 'text-purple-950/65'
                          }`}
                        >
                          {distObj?.nameEn || zone.districtId}
                          {typeof zone.approxDistanceKm === 'number'
                            ? ` · ~${zone.approxDistanceKm.toFixed(1)} km`
                            : ''}
                        </span>
                      </div>
                      <span
                        className={`text-[10px] font-mono font-bold shrink-0 px-1.5 py-0.5 rounded ${
                          isSelected
                            ? 'bg-emerald-950/50 text-white'
                            : 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                        }`}
                      >
                        {t('৳0 Free', '৳০ ফ্রি')}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Doorstep Pickup Details Form */}
            <div className="pt-3 border-t border-emerald-200/80 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold text-purple-950 flex items-center gap-1.5">
                  <Home className="w-3.5 h-3.5 text-purple-800" />
                  {t(
                    'Specific Doorstep Pickup Address & Schedule',
                    'রাইডার পিকআপের বিস্তারিত ঠিকানা ও সময়'
                  )}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                {/* Contact Full Name */}
                <div>
                  <label className="text-[11px] font-bold text-purple-950 block mb-1">
                    {t('Contact Name (নাম)', 'আপনার পুরো নাম')}{' '}
                    <span className="text-rose-700">*</span>
                  </label>
                  <div className="relative">
                    <User className="w-3.5 h-3.5 text-purple-800/70 absolute left-3 top-3" />
                    <input
                      type="text"
                      value={sampleAddr.fullName}
                      onChange={(e) => updateSamplePickupFields({ fullName: e.target.value })}
                      placeholder={t('e.g. Tanvir Ahmed', 'যেমন: তানভীর আহমেদ')}
                      className={`w-full pl-9 pr-3 py-2.5 text-xs rounded-xl border bg-white text-purple-950 focus:outline-none focus:ring-2 focus:ring-purple-950/20 ${
                        showPickupErrors && sampleAddr.fullName.trim().length < 2
                          ? 'border-rose-500 ring-1 ring-rose-500/30'
                          : 'border-cream-300'
                      }`}
                    />
                  </div>
                  {showPickupErrors && sampleAddr.fullName.trim().length < 2 && (
                    <p className="text-[11px] font-semibold text-rose-700 mt-1">
                      {t('Please enter your contact name.', 'অনুগ্রহ করে আপনার পুরো নাম লিখুন।')}
                    </p>
                  )}
                </div>

                {/* Mobile Number */}
                <div>
                  <label className="text-[11px] font-bold text-purple-950 block mb-1">
                    {t('Mobile Number (মোবাইল)', 'মোবাইল নম্বর')}{' '}
                    <span className="text-rose-700">*</span>
                  </label>
                  <div className="relative">
                    <Phone className="w-3.5 h-3.5 text-purple-800/70 absolute left-3 top-3" />
                    <input
                      type="tel"
                      value={sampleAddr.phone}
                      onChange={(e) =>
                        updateSamplePickupFields({ phone: formatBDPhoneInput(e.target.value) })
                      }
                      placeholder="017XXXXXXXX"
                      className={`w-full pl-9 pr-3 py-2.5 text-xs rounded-xl border bg-white text-purple-950 font-mono focus:outline-none focus:ring-2 focus:ring-purple-950/20 ${
                        showPickupErrors && !isPhoneValid
                          ? 'border-rose-500 ring-1 ring-rose-500/30'
                          : 'border-cream-300'
                      }`}
                    />
                  </div>
                  {showPickupErrors && !isPhoneValid && (
                    <p className="text-[11px] font-semibold text-rose-700 mt-1">
                      {t(
                        'Enter a valid 11-digit BD mobile number (01XXXXXXXXX).',
                        'সঠিক ১১ সংখ্যার মোবাইল নম্বর দিন (01XXXXXXXXX)।'
                      )}
                    </p>
                  )}
                </div>

                {/* House #, Road #, Sector */}
                <div>
                  <label className="text-[11px] font-bold text-purple-950 block mb-1">
                    {t('House #, Road #, Block / Lane', 'বাড়ি নং, রোড নং, ব্লক / লেন')}{' '}
                    <span className="text-rose-700">*</span>
                  </label>
                  <input
                    type="text"
                    value={sampleAddr.streetAddress}
                    onChange={(e) => updateSamplePickupFields({ streetAddress: e.target.value })}
                    placeholder={t(
                      'e.g. House 18, Road 3, Oxygen Housing',
                      'যেমন: বাড়ি ১৮, রোড ৩, অক্সিজেন হাউজিং'
                    )}
                    className={`w-full px-3 py-2.5 text-xs rounded-xl border bg-white text-purple-950 focus:outline-none focus:ring-2 focus:ring-purple-950/20 ${
                      showPickupErrors && sampleAddr.streetAddress.trim().length < 3
                        ? 'border-rose-500 ring-1 ring-rose-500/30'
                        : 'border-cream-300'
                    }`}
                  />
                  {showPickupErrors && sampleAddr.streetAddress.trim().length < 3 && (
                    <p className="text-[11px] font-semibold text-rose-700 mt-1">
                      {t(
                        'Enter house and road details for runner pickup.',
                        'রাইডার পিকআপের জন্য বাড়ি ও রোডের বিবরণ দিন।'
                      )}
                    </p>
                  )}
                </div>

                {/* Apartment / Flat & Landmark */}
                <div>
                  <label className="text-[11px] font-bold text-purple-950 block mb-1">
                    {t(
                      'Apartment / Flat & Nearby Landmark',
                      'ফ্ল্যাট নম্বর ও পরিচিত স্থান (ঐচ্ছিক)'
                    )}
                  </label>
                  <input
                    type="text"
                    value={sampleAddr.apartmentFloor || ''}
                    onChange={(e) => updateSamplePickupFields({ apartmentFloor: e.target.value })}
                    placeholder={t(
                      'e.g. Flat 4A, Beside Central Mosque',
                      'যেমন: ফ্ল্যাট ৪এ, কেন্দ্রীয় মসজিদের পাশে'
                    )}
                    className="w-full px-3 py-2.5 text-xs rounded-xl border border-cream-300 bg-white text-purple-950 focus:outline-none focus:ring-2 focus:ring-purple-950/20"
                  />
                </div>

                {/* Pickup Date */}
                <div>
                  <label className="text-[11px] font-bold text-purple-950 block mb-1">
                    {t('Pickup Date (পিকআপের তারিখ)', 'পিকআপের তারিখ')}{' '}
                    <span className="text-rose-700">*</span>
                  </label>
                  <div className="relative">
                    <Calendar className="w-3.5 h-3.5 text-purple-800/70 absolute left-3 top-3 pointer-events-none" />
                    <input
                      type="date"
                      min={todayIso}
                      value={sampleAddr.pickupDate}
                      onChange={(e) => updateSamplePickupFields({ pickupDate: e.target.value })}
                      className={`w-full pl-9 pr-3 py-2.5 text-xs rounded-xl border bg-white text-purple-950 font-mono focus:outline-none focus:ring-2 focus:ring-purple-950/20 ${
                        showPickupErrors && !sampleAddr.pickupDate
                          ? 'border-rose-500 ring-1 ring-rose-500/30'
                          : 'border-cream-300'
                      }`}
                    />
                  </div>
                </div>

                {/* Preferred Pickup Time Slot */}
                <div>
                  <label className="text-[11px] font-bold text-purple-950 block mb-1">
                    {t('Preferred Pickup Time Slot', 'পিকআপের সুবিধাজনক সময়')}
                  </label>
                  <div className="relative">
                    <Clock className="w-3.5 h-3.5 text-purple-800/70 absolute left-3 top-3 pointer-events-none" />
                    <select
                      value={sampleAddr.pickupSlot || 'morning'}
                      onChange={(e) =>
                        updateSamplePickupFields({
                          pickupSlot: e.target.value as 'morning' | 'afternoon' | 'evening',
                        })
                      }
                      className="w-full pl-9 pr-3 py-2.5 text-xs rounded-xl border border-cream-300 bg-white text-purple-950 font-semibold focus:outline-none focus:ring-2 focus:ring-purple-950/20 cursor-pointer"
                    >
                      <option value="morning">{t('Morning (10 AM – 1 PM)', 'সকাল (১০টা – ১টা)')}</option>
                      <option value="afternoon">{t('Afternoon (2 PM – 5 PM)', 'দুপুর (২টা – ৫টা)')}</option>
                      <option value="evening">{t('Evening (5 PM – 8 PM)', 'সন্ধ্যা (৫টা – ৮টা)')}</option>
                    </select>
                  </div>
                </div>
              </div>
            </div>

            {/* Make This Delivery Location as Default */}
            <label
              className={`flex items-start gap-3 p-3.5 rounded-xl border cursor-pointer transition-colors min-h-[44px] ${
                useAsDefaultDelivery
                  ? 'bg-white border-emerald-400 shadow-2xs'
                  : 'bg-white/80 border-cream-300 hover:border-purple-400'
              }`}
            >
              <input
                type="checkbox"
                checked={useAsDefaultDelivery}
                onChange={(e) => handleToggleDefaultDelivery(e.target.checked)}
                className="mt-0.5 w-4 h-4 rounded border-purple-900 text-emerald-700 focus:ring-emerald-600 cursor-pointer shrink-0 accent-emerald-700"
              />
              <div className="text-xs leading-snug">
                <span className="font-bold text-purple-950 block">
                  {t(
                    'Make this pickup location my default delivery location',
                    'এই পিকআপ ঠিকানাটি আমার ডিফল্ট ডেলিভারি ঠিকানা হিসেবে সেট করুন'
                  )}
                </span>
                <span className="text-[11px] text-purple-950/75 block mt-0.5">
                  {useAsDefaultDelivery
                    ? t(
                        'Your finished garment will be delivered free (৳0) to this same address — no re-entry needed in Step 3.',
                        'সেলাই শেষে পোশাক এই একই ঠিকানায় ফ্রি (৳০) ডেলিভারি করা হবে — ধাপ ৩-এ আলাদা ঠিকানা দিতে হবে না।'
                      )
                    : t(
                        'Sample pickup stays free here. You will enter your final delivery address separately in Step 3.',
                        'স্যাম্পল পিকআপ এখান থেকে ফ্রি নেওয়া হবে। ধাপ ৩-এ আলাদা ডেলিভারি ঠিকানা দিতে হবে।'
                      )}
                </span>
              </div>
            </label>
          </>
        )}
      </div>

      {onProceed && (
        <div className="pt-2 flex justify-end">
          <button
            type="button"
            onClick={onProceed}
            className="px-6 py-3 bg-purple-950 hover:bg-purple-900 text-cream-50 text-xs font-bold rounded-xl shadow-md transition-all cursor-pointer flex items-center gap-2"
          >
            <span>{t('Confirm & Continue to Style Options', 'কনফার্ম করে স্টাইল অপশনে যান')}</span>
            <Check className="w-4 h-4" />
          </button>
        </div>
      )}
    </div>
  );
};
