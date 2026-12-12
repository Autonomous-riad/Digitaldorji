import React, { useEffect, useState, useCallback } from 'react';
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
  AlertTriangle,
} from 'lucide-react';
import {
  DEFAULT_SHOP_LAT,
  DEFAULT_SHOP_LNG,
  DEFAULT_SERVICE_RADIUS_KM,
  evaluateStoreFreeZone,
} from '../utils/geoDistance';
import { SamplePickupAddress } from '../types/tailor';
import { formatBDPhoneInput, normalizeBDPhone, bdPhoneRegex } from '../utils/validation';
import { StoreFreeZoneMap, StoreFreeZoneSelection } from './maps/StoreFreeZoneMap';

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
    deliverySameAsPickup,
    setDeliverySameAsPickup,
    setMeasurementMethod,
  } = useTailor();

  const [showPickupErrors, setShowPickupErrors] = useState(false);

  useEffect(() => {
    if (validationAttempt > 0) {
      setShowPickupErrors(true);
    }
  }, [validationAttempt]);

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
  }, [referenceClothDetails.pickupMode, referenceClothDetails.usePhotoAndDimensionsOnly]);

  const shopLat =
    typeof shopSettings?.shopLat === 'number' && Number.isFinite(shopSettings.shopLat)
      ? shopSettings.shopLat
      : DEFAULT_SHOP_LAT;
  const shopLng =
    typeof shopSettings?.shopLng === 'number' && Number.isFinite(shopSettings.shopLng)
      ? shopSettings.shopLng
      : DEFAULT_SHOP_LNG;
  const freeRadiusKm =
    typeof shopSettings?.pickupServiceRadiusKm === 'number' && shopSettings.pickupServiceRadiusKm > 0
      ? shopSettings.pickupServiceRadiusKm
      : DEFAULT_SERVICE_RADIUS_KM;

  const useAsDefaultDelivery = deliverySameAsPickup;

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
    thana: referenceClothDetails.samplePickupAddress?.thana || '',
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

  const zoneEval = evaluateStoreFreeZone(
    sampleAddr.customerLat,
    sampleAddr.customerLng,
    shopLat,
    shopLng,
    freeRadiusKm
  );

  const sampleDetailsRef = React.useRef<HTMLDivElement | null>(null);
  const sampleNameInputRef = React.useRef<HTMLInputElement | null>(null);
  const sampleStreetInputRef = React.useRef<HTMLInputElement | null>(null);

  const phoneClean = normalizeBDPhone(sampleAddr.phone).replace(/\s|-/g, '');
  const isPhoneValid = bdPhoneRegex.test(phoneClean);
  const showSampleDetails = zoneEval.hasCoordinates && zoneEval.isInsideFreeZone;

  const updateSamplePickupFields = useCallback(
    (
      patch: Partial<SamplePickupAddress>,
      extraRefPatch?: Partial<typeof referenceClothDetails>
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

      // Always keep Step 3 Part A (Pickup Location & Details) synced with Sample Pickup.
      // TailorContext automatically mirrors to deliveryAddress while deliverySameAsPickup is checked.
      updatePickupAddress({
        fullName: nextSampleAddr.fullName,
        phone: nextSampleAddr.phone,
        division: nextSampleAddr.division,
        district: nextSampleAddr.district,
        thana: nextSampleAddr.thana,
        area: nextSampleAddr.area,
        freePickupZoneId: nextSampleAddr.freePickupZoneId,
        oxygenZoneId: undefined,
        streetAddress: nextSampleAddr.streetAddress,
        apartmentFloor: nextSampleAddr.apartmentFloor || '',
        pickupDate: nextSampleAddr.pickupDate,
        pickupSlot: nextSampleAddr.pickupSlot,
        customerLat: nextSampleAddr.customerLat,
        customerLng: nextSampleAddr.customerLng,
        formattedAddress: nextSampleAddr.formattedAddress,
        distanceFromShopKm: nextSampleAddr.distanceFromShopKm,
        routeSummary: nextSampleAddr.routeSummary,
      });
    },
    [sampleAddr, updateReferenceClothDetails, updatePickupAddress]
  );

  const handleMapLocationSelect = useCallback(
    (sel: StoreFreeZoneSelection) => {
      // Keep GPS / map-pin coordinates separate from manually entered address text.
      // Only suggest streetAddress if the user chose a Google Places search result and streetAddress is still blank.
      const patch: Partial<SamplePickupAddress> = {
        customerLat: sel.lat,
        customerLng: sel.lng,
        distanceFromShopKm: sel.distanceKm,
        formattedAddress:
          sel.formattedAddress ||
          sel.displayName ||
          (sel.routeSummary ? sampleAddr.formattedAddress : undefined),
        routeSummary:
          sel.routeSummary ??
          (sel.lat === sampleAddr.customerLat && sel.lng === sampleAddr.customerLng
            ? sampleAddr.routeSummary
            : undefined),
        freePickupZoneId: undefined,
      };

      if (sel.source === 'place_autocomplete' && !sampleAddr.streetAddress.trim() && sel.formattedAddress) {
        patch.streetAddress = sel.formattedAddress;
      }

      if (sel.source === 'place_autocomplete' && !sampleAddr.area.trim() && sel.displayName) {
        patch.area = sel.displayName;
      }

      updateSamplePickupFields(patch, {
        selectedPickupZoneId: undefined,
      });

      if (!sel.routeSummary && sel.isInsideFreeZone) {
        window.setTimeout(() => {
          sampleDetailsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
          const nextFocus = sampleAddr.fullName.trim()
            ? sampleStreetInputRef.current
            : sampleNameInputRef.current;
          nextFocus?.focus({ preventScroll: true });
        }, 100);
      }
    },
    [sampleAddr.fullName, sampleAddr.streetAddress, sampleAddr.area, sampleAddr.formattedAddress, sampleAddr.customerLat, sampleAddr.customerLng, sampleAddr.routeSummary, updateSamplePickupFields]
  );

  const handleToggleDefaultDelivery = (checked: boolean) => {
    setDeliverySameAsPickup(checked);
    updateSamplePickupFields({}, { useAsDefaultDelivery: checked });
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

  const isOutOfZone = zoneEval.hasCoordinates && !zoneEval.isInsideFreeZone;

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
                'Upload pictures of the sample item you will hand over to our pickup person, then pin your exact location inside the green free zone on Google Maps.',
                'রাইডারের হাতে যে স্যাম্পলটি দেবেন সেটির ছবি আপলোড করুন এবং গুগল ম্যাপের সবুজ ফ্রি জোনের ভেতরে আপনার সঠিক অবস্থান পিন করুন।'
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

      {/* SECTION 2: LIVE GOOGLE MAPS FREE PICKUP ZONE & DOORSTEP DETAILS */}
      <div
        id="sample-pickup-zone-selector"
        className={`p-4 sm:p-5 rounded-xl border space-y-4 transition-colors ${
          zoneEval.isInsideFreeZone
            ? 'bg-emerald-50/50 border-emerald-300'
            : isOutOfZone
            ? 'bg-red-50/50 border-red-300'
            : 'bg-white border-stone-200'
        }`}
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-start gap-2">
            <MapPin
              className={`w-4 h-4 shrink-0 mt-0.5 ${
                zoneEval.isInsideFreeZone
                  ? 'text-emerald-700'
                  : isOutOfZone
                  ? 'text-red-600'
                  : 'text-purple-900'
              }`}
            />
            <div>
              <h5 className="text-xs sm:text-sm font-bold text-purple-950">
                {t(
                  `2. Pin Your Exact Pickup Location on Google Maps (Free within ${freeRadiusKm.toFixed(1)} km · ৳0)`,
                  `২. গুগল ম্যাপে পিকআপ লোকেশন পিন করুন (${freeRadiusKm.toFixed(1)} কি.মি. এর মধ্যে ফ্রি · ৳০)`
                )}
                <span className="text-rose-700 ml-1">*</span>
              </h5>
              <p className="text-[11px] text-purple-950/75 mt-0.5">
                {t(
                  'Tap "Pin Location on Map" to search or position your pin inside the green free circle, then enter your house & pickup schedule below.',
                  '"ম্যাপে পিন করুন" চেপে সবুজ ফ্রি বৃত্তের ভেতরে আপনার অবস্থান খুঁজুন বা পিন করুন, এরপর নিচে বাসার বিবরণ ও পিকআপ সময় দিন।'
                )}
              </p>
            </div>
          </div>
          <span className="text-[11px] font-mono font-bold text-emerald-800 bg-white border border-emerald-200 px-2.5 py-1 rounded-lg self-start sm:self-auto shrink-0 tabular-nums">
            {t(`Free Radius: ${freeRadiusKm.toFixed(1)} km`, `ফ্রি এরিয়া: ${freeRadiusKm.toFixed(1)} কি.মি.`)}
          </span>
        </div>

        {/* Interactive Google Maps Picker */}
        <StoreFreeZoneMap
          mode="customer"
          shopLat={shopLat}
          shopLng={shopLng}
          shopName={shopSettings?.shopName || 'Digital Dorji Workshop'}
          radiusKm={freeRadiusKm}
          selectedLat={sampleAddr.customerLat}
          selectedLng={sampleAddr.customerLng}
          selectedFormattedAddress={sampleAddr.formattedAddress}
          selectedRouteSummary={sampleAddr.routeSummary}
          onSelectLocation={handleMapLocationSelect}
          t={t}
          locationTitleEn="Sample Pickup Area & Location"
          locationTitleBn="স্যাম্পল পিকআপ এলাকা ও অবস্থান"
          pinTooltipEn="Your sample will be picked up here"
          pinTooltipBn="এখান থেকে আপনার স্যাম্পল সংগ্রহ করা হবে"
          confirmButtonLabelEn="Confirm Location & Enter Pickup Details"
          confirmButtonLabelBn="অবস্থান নিশ্চিত করে পিকআপ বিবরণ দিন"
          legendCircleLabelEn={`Free Sample Pickup (${freeRadiusKm.toFixed(1)} km)`}
          legendCircleLabelBn={`ফ্রি স্যাম্পল পিকআপ (${freeRadiusKm.toFixed(1)} কি.মি.)`}
          inZoneLabelEn="Inside Store Free Sample Pickup Zone"
          inZoneLabelBn="স্টোরের ফ্রি স্যাম্পল পিকআপ জোনের ভেতরে"
          inZoneFeeLabelEn="৳0 FREE SAMPLE PICKUP"
          inZoneFeeLabelBn="৳০ ফ্রি স্যাম্পল পিকআপ"
          outOfZoneMessageEn={`Sample Pickup is unavailable outside our ${freeRadiusKm.toFixed(1)} km store free zone. Move your pin inside the green circle, or switch to Manual / Standard Size measurements.`}
          outOfZoneMessageBn={`আমাদের স্টোরের ${freeRadiusKm.toFixed(1)} কি.মি. ফ্রি জোনের বাইরে স্যাম্পল পিকআপ সম্ভব নয়। সবুজ বৃত্তের ভেতরে পিন করুন অথবা ম্যানুয়াল/রেডি সাইজ মাপ বেছে নিন।`}
        />

        {showPickupErrors && !zoneEval.hasCoordinates && (
          <div className="px-3 py-2 rounded-lg bg-rose-50 border border-rose-200 text-[11px] font-semibold text-rose-800 flex items-center gap-2">
            <AlertTriangle className="w-3.5 h-3.5 text-rose-700 shrink-0" />
            <span>
              {t(
                'Please pin your exact pickup location inside the green free zone on the map above.',
                'অনুগ্রহ করে উপরের গুগল ম্যাপে সবুজ ফ্রি জোনের ভেতরে আপনার অবস্থান পিন করুন।'
              )}
            </span>
          </div>
        )}

        {isOutOfZone && (
          <div className="p-3.5 rounded-xl bg-white border border-red-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <p className="text-xs text-red-900 font-medium">
              {t(
                'Need tailoring outside our local pickup circle? You can enter your measurements or pick a standard size for nationwide delivery.',
                'ফ্রি পিকআপ জোনের বাইরে থেকে অর্ডার করতে চাইলে ম্যানুয়াল বা রেডি সাইজ মাপ দিয়ে সারাদেশে ডেলিভারি নিতে পারেন।'
              )}
            </p>
            <button
              type="button"
              onClick={() => setMeasurementMethod('custom_manual')}
              className="px-3.5 py-2 rounded-lg bg-purple-950 hover:bg-purple-900 text-white text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0"
            >
              {t('Switch to Manual Measurements', 'ম্যানুয়াল মাপে যান')}
            </button>
          </div>
        )}

        {/* Doorstep Pickup Details Form — Revealed once pinned inside free zone */}
        {showSampleDetails ? (
        <div
          ref={sampleDetailsRef}
          className="pt-3 border-t border-stone-200 space-y-3 animate-fadeIn"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold text-purple-950 flex items-center gap-1.5">
              <Home className="w-3.5 h-3.5 text-purple-800" />
              {t(
                'Specific Doorstep Pickup Address & Schedule',
                'রাইডার পিকআপের বিস্তারিত ঠিকানা ও সময়'
              )}
            </span>
            {sampleAddr.area && (
              <span className="text-[11px] font-medium text-stone-600 truncate max-w-[220px]">
                {t('Area:', 'এলাকা:')} <strong className="text-stone-900">{sampleAddr.area}</strong>
              </span>
            )}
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
                  ref={sampleNameInputRef}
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
                ref={sampleStreetInputRef}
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

            {/* Area / Neighborhood (Manual Entry) */}
            <div>
              <label className="text-[11px] font-bold text-purple-950 block mb-1">
                {t('Area / Neighborhood (এলাকা)', 'এলাকা / মহল্লা')}
              </label>
              <input
                type="text"
                value={sampleAddr.area}
                onChange={(e) => updateSamplePickupFields({ area: e.target.value })}
                placeholder={t('e.g. Oxygen Mor, Bayazid', 'যেমন: অক্সিজেন মোড়, বায়েজিদ')}
                className="w-full px-3 py-2.5 text-xs rounded-xl border border-cream-300 bg-white text-purple-950 focus:outline-none focus:ring-2 focus:ring-purple-950/20"
              />
            </div>

            {/* Apartment / Flat & Landmark */}
            <div>
              <label className="text-[11px] font-bold text-purple-950 block mb-1">
                {t(
                  'Building / Flat & Nearby Landmark',
                  'ভবন / ফ্ল্যাট নম্বর ও পরিচিত স্থান (ঐচ্ছিক)'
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
                      'Your finished garment will be delivered free (৳0) to this same pinned location — no re-entry needed in Step 3.',
                      'সেলাই শেষে পোশাক এই একই পিন করা ঠিকানায় ফ্রি (৳০) ডেলিভারি করা হবে — ধাপ ৩-এ আলাদা ঠিকানা দিতে হবে না।'
                    )
                  : t(
                      'Sample pickup stays free here. You will pin or enter your final delivery address separately in Step 3.',
                      'স্যাম্পল পিকআপ এখান থেকে ফ্রি নেওয়া হবে। ধাপ ৩-এ আলাদা ডেলিভারি ঠিকানা দিতে হবে।'
                    )}
              </span>
            </div>
          </label>
        </div>
        ) : (
          !isOutOfZone && (
            <div className="p-3.5 rounded-xl bg-stone-50 border border-dashed border-stone-300 flex items-center gap-2.5 text-xs text-stone-600">
              <MapPin className="w-4 h-4 text-purple-900 shrink-0" />
              <span>
                {t(
                  'Pin your sample pickup location inside the green circle above first — your contact, house address, and pickup schedule will open right here.',
                  'প্রথমে উপরের ম্যাপে সবুজ ফ্রি বৃত্তের ভেতরে আপনার স্যাম্পল পিকআপ লোকেশন পিন করুন — এরপর নাম, বাসার ঠিকানা ও পিকআপ সময় এখানে খুলবে।'
                )}
              </span>
            </div>
          )
        )}
      </div>

      {onProceed && (
        <div className="pt-2 flex justify-end">
          <button
            type="button"
            onClick={onProceed}
            disabled={isOutOfZone}
            className={`px-6 py-3 text-xs font-bold rounded-xl shadow-xs transition-all flex items-center gap-2 whitespace-nowrap ${
              isOutOfZone
                ? 'bg-[#E5E2DB] text-[#5C6677] cursor-not-allowed'
                : 'bg-[#2C3A52] hover:bg-[#1F2A3D] text-[#FCFBF8] cursor-pointer'
            }`}
          >
            <span>
              {isOutOfZone
                ? t('Out of Pickup Zone — Move Pin Inside Circle', 'পিকআপ জোনের বাইরে — সবুজ বৃত্তের ভেতরে পিন করুন')
                : t('Confirm & Continue to Fabric & Pickup', 'কনফার্ম করে কাপড় ও পিকআপে যান')}
            </span>
            {!isOutOfZone && <Check className="w-4 h-4" />}
          </button>
        </div>
      )}
    </div>
  );
};
