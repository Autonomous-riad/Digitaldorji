import React, { useEffect, useRef, useState } from 'react';
import { X, Scissors, MessageCircle, Upload, Trash2, Loader2, Calendar, Clock, MapPin } from 'lucide-react';
import {
  ALTERATION_FIT_ISSUES,
  ALTERATION_TIME_SLOTS,
  AlterationRequest,
  buildAlterationWhatsAppUrl,
} from '../../utils/alterationRules';
import { alterationsApi, uploadApi } from '../../services/api';

interface RequestAlterationModalProps {
  isOpen: boolean;
  onClose: () => void;
  order: any;
  lang: 'en' | 'bn';
  isAuthenticatedCustomer: boolean;
  guestPhone?: string;
  shopWhatsappPhone?: string | null;
  daysRemaining?: number;
  onSubmitted: (request: AlterationRequest) => void;
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Failed to read image file'));
    reader.readAsDataURL(file);
  });
}

function resolveDefaultAddress(order: any): string {
  if (!order) return '';
  if (typeof order.deliveryAddress === 'string' && order.deliveryAddress.trim()) {
    return order.deliveryAddress.trim();
  }
  const addr = order.deliveryAddress || order.pickupAddress || order.address;
  if (!addr || typeof addr !== 'object') return '';
  return [addr.street || addr.addressLine, addr.area, addr.thana, addr.district || addr.city]
    .filter(Boolean)
    .join(', ');
}

export const RequestAlterationModal: React.FC<RequestAlterationModalProps> = ({
  isOpen,
  onClose,
  order,
  lang,
  isAuthenticatedCustomer,
  guestPhone,
  shopWhatsappPhone,
  daysRemaining,
  onSubmitted,
}) => {
  const isBn = lang === 'bn';
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [selectedIssues, setSelectedIssues] = useState<string[]>([]);
  const [note, setNote] = useState('');
  const [pickupAddress, setPickupAddress] = useState('');
  const [preferredPickupDate, setPreferredPickupDate] = useState('');
  const [preferredTimeSlot, setPreferredTimeSlot] = useState<string>('afternoon');
  const [photoUrls, setPhotoUrls] = useState<string[]>([]);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!isOpen || !order) return;
    setSelectedIssues([]);
    setNote('');
    setPickupAddress(resolveDefaultAddress(order));
    setPreferredPickupDate('');
    setPreferredTimeSlot('afternoon');
    setPhotoUrls([]);
    setError('');
  }, [isOpen, order?.id, order?.orderNumber]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !submitting && !uploadingPhoto) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isOpen, submitting, uploadingPhoto, onClose]);

  if (!isOpen || !order) return null;

  const orderNumber = order.orderNumber || order.id || '';
  const garmentLabel = isBn
    ? order.garment?.nameBn || order.garmentNameBn || order.garment?.nameEn || order.garmentName || 'কাস্টম পোশাক'
    : order.garment?.nameEn || order.garmentName || 'Custom Garment';

  const toggleIssue = (key: string) => {
    setSelectedIssues((prev) =>
      prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]
    );
  };

  const handlePhotoSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (photoUrls.length >= 3) {
      setError(
        isBn
          ? 'সর্বোচ্চ ৩টি ছবি যুক্ত করা যাবে।'
          : 'You can attach up to 3 photos.'
      );
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setError(
        isBn
          ? 'ছবির সাইজ ৫MB-এর কম হতে হবে।'
          : 'Each photo must be smaller than 5MB.'
      );
      return;
    }
    setError('');
    setUploadingPhoto(true);
    try {
      const dataUrl = await readFileAsDataUrl(file);
      const uploaded = await uploadApi.uploadImage(dataUrl, file.name);
      if (uploaded?.url) {
        setPhotoUrls((prev) => [...prev, uploaded.url]);
      }
    } catch (err: any) {
      setError(
        err?.message ||
          (isBn ? 'ছবি আপলোড করা যায়নি।' : 'Failed to upload photo. Please try again.')
      );
    } finally {
      setUploadingPhoto(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (selectedIssues.length === 0 && !note.trim()) {
      setError(
        isBn
          ? 'অন্তত একটি ফিটিং সমস্যা নির্বাচন করুন অথবা সংক্ষিপ্ত নোট লিখুন।'
          : 'Please select at least one fit issue or write a short note for our tailor.'
      );
      return;
    }

    setSubmitting(true);
    try {
      const res = await alterationsApi.submitRequest({
        orderId: order.id,
        orderNumber: order.orderNumber,
        phone: guestPhone || order.customerPhone || order.phone,
        issues: selectedIssues,
        note: note.trim(),
        photoUrls: isAuthenticatedCustomer ? photoUrls : [],
        pickupAddress: pickupAddress.trim(),
        preferredPickupDate: preferredPickupDate || undefined,
        preferredTimeSlot: preferredTimeSlot || undefined,
      });
      if (res?.request) {
        onSubmitted(res.request);
      }
      onClose();
    } catch (err: any) {
      const serverBn = err?.data?.errorBn;
      setError(
        (isBn && serverBn) ||
          err?.message ||
          (isBn
            ? 'আবেদন জমা দেওয়া যায়নি। অনুগ্রহ করে আবার চেষ্টা করুন।'
            : 'Unable to submit your alteration request right now. Please try again.')
      );
    } finally {
      setSubmitting(false);
    }
  };

  const waUrl = buildAlterationWhatsAppUrl(shopWhatsappPhone, {
    orderNumber,
    garmentName: garmentLabel,
    issues: selectedIssues,
    note,
    lang,
  });

  const minDate = new Date().toISOString().split('T')[0];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F172A]/60 p-3 sm:p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="request-alteration-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && !submitting && !uploadingPhoto) {
          onClose();
        }
      }}
    >
      <div className="w-full max-w-lg max-h-[90vh] flex flex-col overflow-hidden rounded-2xl border border-[#DCE0E6] bg-[#FCFBF8] shadow-xl">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-[#DCE0E6] bg-[#F6F4EF] px-4 sm:px-6 py-4 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#1E293B] text-[#FCFBF8]">
              <Scissors className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <h3
                id="request-alteration-title"
                className="text-sm sm:text-base font-bold text-[#0F172A]"
              >
                {isBn ? '৭ দিনের ফ্রি অলটারেশন আবেদন' : 'Request 7-Day Free Alteration'}
              </h3>
              <p className="text-xs text-[#475569] tabular-nums truncate mt-0.5">
                #{orderNumber} · {garmentLabel}
                {typeof daysRemaining === 'number' && daysRemaining > 0
                  ? isBn
                    ? ` · ${daysRemaining} দিন বাকি`
                    : ` · ${daysRemaining}d left`
                  : ''}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={submitting || uploadingPhoto}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-[#475569] transition hover:bg-white hover:text-[#0F172A] cursor-pointer"
            aria-label={isBn ? 'বন্ধ করুন' : 'Close'}
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Form body */}
        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto px-4 sm:px-6 py-4 sm:py-5 space-y-5">
          {/* 1. Fit Issues Checklist */}
          <div>
            <label className="block text-xs font-bold text-[#0F172A] mb-2">
              {isBn
                ? 'কোন জায়গায় সমন্বয় প্রয়োজন? (একাধিক নির্বাচন করা যাবে)'
                : 'What needs adjustment? (Select all that apply)'}
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {ALTERATION_FIT_ISSUES.map((issue) => {
                const checked = selectedIssues.includes(issue.key);
                return (
                  <label
                    key={issue.key}
                    className={`flex min-h-[42px] cursor-pointer items-center gap-2.5 rounded-xl border px-3 py-2 text-xs transition-colors ${
                      checked
                        ? 'border-[#1E293B] bg-[#EFECE6] font-semibold text-[#0F172A]'
                        : 'border-[#DCE0E6] bg-white text-[#334155] hover:border-[#94A3B8]'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleIssue(issue.key)}
                      className="h-4 w-4 accent-[#1E293B] shrink-0"
                    />
                    <span className="leading-snug">{isBn ? issue.labelBn : issue.labelEn}</span>
                  </label>
                );
              })}
            </div>
          </div>

          {/* 2. Tailor Note */}
          <div>
            <label htmlFor="alt-tailor-note" className="block text-xs font-bold text-[#0F172A] mb-1.5">
              {isBn ? 'মাস্টার দর্জির জন্য নোট' : 'Note for our master tailor'}
            </label>
            <textarea
              id="alt-tailor-note"
              rows={3}
              maxLength={1000}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder={
                isBn
                  ? 'যেমন: বুকের দুই পাশে আধা ইঞ্চি ঢিলা করতে হবে, হাতার লম্বা ১ ইঞ্চি কমাতে হবে...'
                  : 'e.g. Loosen chest by 0.5 inch on both sides, shorten sleeve by 1 inch...'
              }
              className="w-full rounded-xl border border-[#C5CBD4] bg-white px-3 py-2.5 text-sm text-[#0F172A] outline-none focus:border-[#1E293B] focus:ring-2 focus:ring-[#1E293B]/10"
            />
          </div>

          {/* 3. Optional Reference Photos */}
          <div>
            <div className="flex items-center justify-between gap-2 mb-1.5">
              <label className="text-xs font-bold text-[#0F172A]">
                {isBn ? 'রেফারেন্স ছবি (ঐচ্ছিক, সর্বোচ্চ ৩টি)' : 'Reference photos (optional, max 3)'}
              </label>
              <span className="text-[11px] text-[#64748B] tabular-nums">
                {photoUrls.length}/3
              </span>
            </div>

            {isAuthenticatedCustomer ? (
              <div className="space-y-2.5">
                {photoUrls.length > 0 && (
                  <div className="flex flex-wrap gap-2">
                    {photoUrls.map((url, idx) => (
                      <div
                        key={url + idx}
                        className="relative h-16 w-16 overflow-hidden rounded-xl border border-[#DCE0E6] bg-white"
                      >
                        <img
                          src={url}
                          alt={`Alteration reference ${idx + 1}`}
                          referrerPolicy="no-referrer"
                          className="h-full w-full object-cover"
                        />
                        <button
                          type="button"
                          onClick={() => setPhotoUrls((prev) => prev.filter((_, i) => i !== idx))}
                          className="absolute right-1 top-1 flex h-6 w-6 items-center justify-center rounded-lg bg-[#0F172A]/80 text-white hover:bg-rose-700 cursor-pointer"
                          aria-label={isBn ? 'ছবি মুছুন' : 'Remove photo'}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                {photoUrls.length < 3 && (
                  <>
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/jpeg,image/png,image/webp,image/gif"
                      onChange={handlePhotoSelect}
                      className="hidden"
                    />
                    <button
                      type="button"
                      disabled={uploadingPhoto}
                      onClick={() => fileInputRef.current?.click()}
                      className="inline-flex min-h-[42px] items-center gap-2 rounded-xl border border-[#C5CBD4] bg-white px-4 py-2 text-xs font-semibold text-[#0F172A] transition hover:bg-[#F6F4EF] disabled:opacity-60 cursor-pointer"
                    >
                      {uploadingPhoto ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <Upload className="h-4 w-4" />
                      )}
                      <span>
                        {uploadingPhoto
                          ? isBn
                            ? 'আপলোড হচ্ছে...'
                            : 'Uploading...'
                          : isBn
                          ? 'ছবি যুক্ত করুন'
                          : 'Upload Photo'}
                      </span>
                    </button>
                  </>
                )}
              </div>
            ) : (
              <p className="text-xs text-[#475569] leading-relaxed">
                {isBn
                  ? 'ছবি পাঠাতে নিচের "হোয়াটসঅ্যাপে পাঠান" বাটন ব্যবহার করুন অথবা লগইন করে সরাসরি আপলোড করুন।'
                  : 'Sign in to upload photos directly here, or use the WhatsApp shortcut below to share photos with our tailor.'}
              </p>
            )}
          </div>

          {/* 4. Free Doorstep Pickup Details */}
          <div className="space-y-3 pt-4 border-t border-[#E5E2DC]">
            <p className="text-xs font-bold text-[#0F172A]">
              {isBn ? 'ফ্রি পিকআপের তথ্য (ঐচ্ছিক)' : 'Free pickup details (optional)'}
            </p>
            <div>
              <label htmlFor="alt-pickup-address" className="mb-1 flex items-center gap-1.5 text-[11px] font-semibold text-[#475569]">
                <MapPin className="h-3.5 w-3.5" />
                <span>{isBn ? 'পিকআপ ঠিকানা' : 'Pickup address'}</span>
              </label>
              <input
                id="alt-pickup-address"
                type="text"
                maxLength={400}
                value={pickupAddress}
                onChange={(e) => setPickupAddress(e.target.value)}
                placeholder={isBn ? 'বাসা, রোড, এলাকা...' : 'House, road, area...'}
                className="w-full min-h-[42px] rounded-xl border border-[#C5CBD4] bg-white px-3 py-2 text-xs text-[#0F172A] outline-none focus:border-[#1E293B]"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="alt-pickup-date" className="mb-1 flex items-center gap-1.5 text-[11px] font-semibold text-[#475569]">
                  <Calendar className="h-3.5 w-3.5" />
                  <span>{isBn ? 'পছন্দের তারিখ' : 'Preferred date'}</span>
                </label>
                <input
                  id="alt-pickup-date"
                  type="date"
                  min={minDate}
                  value={preferredPickupDate}
                  onChange={(e) => setPreferredPickupDate(e.target.value)}
                  className="w-full min-h-[42px] rounded-xl border border-[#C5CBD4] bg-white px-3 py-2 text-xs text-[#0F172A] outline-none focus:border-[#1E293B]"
                />
              </div>

              <div>
                <label htmlFor="alt-pickup-slot" className="mb-1 flex items-center gap-1.5 text-[11px] font-semibold text-[#475569]">
                  <Clock className="h-3.5 w-3.5" />
                  <span>{isBn ? 'সময়' : 'Time slot'}</span>
                </label>
                <select
                  id="alt-pickup-slot"
                  value={preferredTimeSlot}
                  onChange={(e) => setPreferredTimeSlot(e.target.value)}
                  className="w-full min-h-[42px] rounded-xl border border-[#C5CBD4] bg-white px-3 py-2 text-xs text-[#0F172A] outline-none focus:border-[#1E293B]"
                >
                  {ALTERATION_TIME_SLOTS.map((slot) => (
                    <option key={slot.key} value={slot.key}>
                      {isBn ? slot.labelBn : slot.labelEn}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          {error && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-800">
              {error}
            </div>
          )}

          {/* Actions */}
          <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-2.5 pt-2 border-t border-[#E5E2DC]">
            {waUrl ? (
              <a
                href={waUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-[#C5CBD4] bg-white px-4 py-2.5 text-xs font-semibold text-[#0F172A] transition hover:bg-[#F6F4EF] whitespace-nowrap"
              >
                <MessageCircle className="h-4 w-4 text-emerald-700" />
                <span>{isBn ? 'হোয়াটসঅ্যাপে পাঠান' : 'Message on WhatsApp'}</span>
              </a>
            ) : (
              <span />
            )}

            <div className="flex flex-col-reverse sm:flex-row items-stretch sm:items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                disabled={submitting || uploadingPhoto}
                className="min-h-[44px] rounded-xl border border-[#C5CBD4] bg-white px-4 py-2.5 text-xs font-semibold text-[#334155] transition hover:bg-[#F6F4EF] cursor-pointer whitespace-nowrap"
              >
                {isBn ? 'বাতিল' : 'Cancel'}
              </button>
              <button
                type="submit"
                disabled={submitting || uploadingPhoto}
                className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-[#1E293B] px-5 py-2.5 text-xs font-semibold text-[#FCFBF8] transition hover:bg-[#0F172A] disabled:opacity-60 cursor-pointer whitespace-nowrap"
              >
                {submitting ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>{isBn ? 'জমা হচ্ছে...' : 'Submitting...'}</span>
                  </>
                ) : (
                  <span>{isBn ? 'আবেদন জমা দিন' : 'Submit Request'}</span>
                )}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
