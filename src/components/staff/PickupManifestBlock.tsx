import React, { useEffect, useMemo, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  ImageOff,
  Scissors,
  Shirt,
  Tag,
  X,
  ZoomIn,
} from 'lucide-react';
import { useTailor } from '../../context/TailorContext';
import { toBengaliNumerals } from '../../utils/currency';
import { ViewportPortal } from '../common/ViewportPortal';

export interface PickupPhotoItem {
  src: string;
  label: string;
  category: 'fabric' | 'sample';
}

export interface PickupPhotoLightboxState {
  orderNumber: string;
  photos: PickupPhotoItem[];
  index: number;
}

const DATA_IMAGE_RE = /^data:image\/(png|jpe?g|webp|gif);base64,[A-Za-z0-9+/=\s]+$/i;

export function isSafePickupPhotoUrl(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > 10 * 1024 * 1024) return false;
  if (trimmed.startsWith('/uploads/')) return true;
  if (trimmed.startsWith('https://') || trimmed.startsWith('http://')) return true;
  if (DATA_IMAGE_RE.test(trimmed)) return true;
  return false;
}

export function collectPickupPhotos(pickup: any, isBn: boolean): PickupPhotoItem[] {
  const seen = new Set<string>();
  const fabricUrls: string[] = [];
  const sampleUrls: string[] = [];

  const pushUnique = (target: string[], raw: unknown) => {
    if (!isSafePickupPhotoUrl(raw)) return;
    const clean = raw.trim();
    if (seen.has(clean)) return;
    seen.add(clean);
    target.push(clean);
  };

  if (Array.isArray(pickup?.fabricPhotos)) {
    for (const url of pickup.fabricPhotos) pushUnique(fabricUrls, url);
  }
  pushUnique(fabricUrls, pickup?.fabricPhotoUrl);

  if (Array.isArray(pickup?.samplePhotos)) {
    for (const url of pickup.samplePhotos) pushUnique(sampleUrls, url);
  }
  pushUnique(sampleUrls, pickup?.sampleGarmentPhotoUrl);

  const items: PickupPhotoItem[] = [];
  fabricUrls.forEach((src, i) => {
    const base = isBn ? 'নিজস্ব কাপড়ের ছবি' : 'Own Fabric Photo';
    items.push({
      src,
      category: 'fabric',
      label: fabricUrls.length > 1 ? `${base} ${isBn ? toBengaliNumerals(String(i + 1)) : i + 1}` : base,
    });
  });

  sampleUrls.forEach((src, i) => {
    const base = isBn ? 'স্যাম্পল পোশাকের ছবি' : 'Sample Garment Photo';
    items.push({
      src,
      category: 'sample',
      label: sampleUrls.length > 1 ? `${base} ${isBn ? toBengaliNumerals(String(i + 1)) : i + 1}` : base,
    });
  });

  return items;
}

function formatGaz(value: number, isBn: boolean): string {
  const raw = Number.isInteger(value)
    ? String(value)
    : value.toFixed(2).replace(/\.?0+$/, '');
  return isBn ? toBengaliNumerals(raw) : raw;
}

function formatQty(value: number, isBn: boolean): string {
  const rounded = Math.max(1, Math.round(value));
  return isBn ? toBengaliNumerals(String(rounded)) : String(rounded);
}

interface PickupManifestBlockProps {
  pickup: any;
  compact?: boolean;
  onOpenPhoto: (state: PickupPhotoLightboxState) => void;
}

export const PickupManifestBlock: React.FC<PickupManifestBlockProps> = ({
  pickup,
  compact = false,
  onOpenPhoto,
}) => {
  const { lang, t } = useTailor();
  const isBn = lang === 'bn';
  const [brokenUrls, setBrokenUrls] = useState<Record<string, boolean>>({});

  const orderNumber = String(pickup?.orderNumber || pickup?.order_number || pickup?.id || '');

  const pickupKind: 'own_fabric' | 'sample_garment' | 'fabric_and_sample' =
    pickup?.pickupKind === 'sample_garment' ||
    pickup?.pickupKind === 'fabric_and_sample' ||
    pickup?.pickupKind === 'own_fabric'
      ? pickup.pickupKind
      : pickup?.sampleGarmentProvided && !(typeof pickup?.fabricLengthGaz === 'number' && pickup.fabricLengthGaz > 0)
      ? 'sample_garment'
      : 'own_fabric';

  const needsFabric = pickupKind !== 'sample_garment';
  const needsSample =
    pickupKind === 'sample_garment' ||
    pickupKind === 'fabric_and_sample' ||
    Boolean(pickup?.sampleGarmentProvided);

  const pickupKindLabel =
    pickupKind === 'sample_garment'
      ? t('Sample Garment', 'স্যাম্পল পোশাক')
      : pickupKind === 'fabric_and_sample'
      ? t('Own Fabric + Sample', 'নিজস্ব কাপড় + স্যাম্পল')
      : t('Own Fabric', 'নিজস্ব কাপড়');

  const garmentName = (
    isBn
      ? pickup?.garmentNameBn || pickup?.garmentNameEn
      : pickup?.garmentNameEn || pickup?.garmentNameBn
  )?.trim?.() || '';

  const garmentQty =
    typeof pickup?.garmentQuantity === 'number' && Number.isFinite(pickup.garmentQuantity) && pickup.garmentQuantity > 0
      ? Math.round(pickup.garmentQuantity)
      : 1;

  const fabricLengthGaz =
    needsFabric &&
    typeof pickup?.fabricLengthGaz === 'number' &&
    Number.isFinite(pickup.fabricLengthGaz) &&
    pickup.fabricLengthGaz > 0
      ? pickup.fabricLengthGaz
      : null;

  const fabricType = typeof pickup?.fabricType === 'string' ? pickup.fabricType.trim() : '';
  const fabricColor = typeof pickup?.fabricColor === 'string' ? pickup.fabricColor.trim() : '';

  const samplePieceCount = needsSample
    ? typeof pickup?.samplePieceCount === 'number' &&
      Number.isFinite(pickup.samplePieceCount) &&
      pickup.samplePieceCount > 0
      ? Math.round(pickup.samplePieceCount)
      : 1
    : 0;

  const sampleTagNumber = typeof pickup?.sampleTagNumber === 'string' ? pickup.sampleTagNumber.trim() : '';
  const sampleDescription =
    typeof pickup?.sampleGarmentDescription === 'string' ? pickup.sampleGarmentDescription.trim() : '';
  const securityBagCode = typeof pickup?.securityBagCode === 'string' ? pickup.securityBagCode.trim() : '';
  const fabricNotes = typeof pickup?.fabricNotes === 'string' ? pickup.fabricNotes.trim() : '';
  const showNotes =
    Boolean(fabricNotes) &&
    fabricNotes.toLowerCase() !== sampleDescription.toLowerCase();

  const allPhotos = useMemo(() => collectPickupPhotos(pickup, isBn), [pickup, isBn]);
  const fabricPhotoEntries = useMemo(
    () =>
      allPhotos
        .map((photo, globalIndex) => ({ photo, globalIndex }))
        .filter((entry) => entry.photo.category === 'fabric'),
    [allPhotos]
  );
  const samplePhotoEntries = useMemo(
    () =>
      allPhotos
        .map((photo, globalIndex) => ({ photo, globalIndex }))
        .filter((entry) => entry.photo.category === 'sample'),
    [allPhotos]
  );

  const pcsLabel =
    isBn
      ? `${formatQty(garmentQty, true)} পিস`
      : `${garmentQty} ${garmentQty === 1 ? 'pc' : 'pcs'}`;

  const samplePcsLabel =
    isBn
      ? `${formatQty(samplePieceCount, true)} পিস স্যাম্পল`
      : `${samplePieceCount} ${samplePieceCount === 1 ? 'pc' : 'pcs'} Sample`;

  const renderThumbButton = (photo: PickupPhotoItem, globalIndex: number) => {
    const isBroken = Boolean(brokenUrls[photo.src]);
    return (
      <button
        key={`${photo.category}-${globalIndex}`}
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onOpenPhoto({ orderNumber, photos: allPhotos, index: globalIndex });
        }}
        aria-label={`${t('View photo', 'ছবি দেখুন')}: ${photo.label}`}
        className="group relative w-14 h-14 rounded-lg overflow-hidden border border-[#C5CBD4] bg-[#FCFBF8] shrink-0 cursor-pointer focus:outline-none focus:ring-2 focus:ring-[#1E293B]"
      >
        {isBroken ? (
          <div className="w-full h-full flex flex-col items-center justify-center gap-0.5 text-[#64748B] bg-[#EFECE6] px-1">
            <ImageOff className="w-4 h-4" />
            <span className="text-[9px] leading-none truncate max-w-full">
              {t('Image', 'ছবি')}
            </span>
          </div>
        ) : (
          <>
            <img
              src={photo.src}
              alt={photo.label}
              referrerPolicy="no-referrer"
              loading="lazy"
              onError={() => setBrokenUrls((prev) => ({ ...prev, [photo.src]: true }))}
              className="w-full h-full object-cover transition-transform duration-150 group-hover:scale-105"
            />
            <span
              aria-hidden="true"
              className="absolute bottom-1 right-1 w-4 h-4 rounded bg-[#0F172A]/75 text-[#FCFBF8] flex items-center justify-center"
            >
              <ZoomIn className="w-2.5 h-2.5" />
            </span>
          </>
        )}
      </button>
    );
  };

  // Compact variant for Rider Home ("Today's Stops")
  if (compact) {
    const visiblePhotos = allPhotos.slice(0, 4);
    const overflowCount = Math.max(0, allPhotos.length - 4);

    return (
      <div className="rounded-xl border border-[#DCE0E6] bg-[#F6F4EF] px-3 py-2.5 space-y-2 text-xs">
        <div className="flex items-center flex-wrap gap-x-2 gap-y-0.5 text-[#334155]">
          <span className="font-bold text-[#0F172A]">{pickupKindLabel}</span>
          {fabricLengthGaz !== null && (
            <>
              <span className="text-[#94A3B8]" aria-hidden="true">·</span>
              <span className="font-mono tabular-nums font-bold text-[#0F172A]">
                {formatGaz(fabricLengthGaz, isBn)} {t('Gaz', 'গজ')}
              </span>
            </>
          )}
          <span className="text-[#94A3B8]" aria-hidden="true">·</span>
          <span className="font-mono tabular-nums font-semibold text-[#1E293B]">
            {pcsLabel}
            {garmentName ? ` ${garmentName}` : ''}
          </span>
          {needsSample && (
            <>
              <span className="text-[#94A3B8]" aria-hidden="true">·</span>
              <span className="font-mono tabular-nums font-semibold text-[#1E293B]">
                {samplePcsLabel}
              </span>
            </>
          )}
          {sampleTagNumber && (
            <>
              <span className="text-[#94A3B8]" aria-hidden="true">·</span>
              <span className="font-mono tabular-nums text-[#475569]">
                #{sampleTagNumber}
              </span>
            </>
          )}
        </div>

        {(fabricType || fabricColor || sampleDescription) && (
          <p className="text-[11px] text-[#475569] truncate">
            {[fabricType, fabricColor, sampleDescription].filter(Boolean).join(' · ')}
          </p>
        )}

        {allPhotos.length > 0 && (
          <div className="flex items-center gap-2 overflow-x-auto pt-0.5">
            {visiblePhotos.map((photo, idx) => renderThumbButton(photo, idx))}
            {overflowCount > 0 && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onOpenPhoto({ orderNumber, photos: allPhotos, index: 4 });
                }}
                className="w-14 h-14 rounded-lg border border-[#C5CBD4] bg-[#EFECE6] hover:bg-[#DCE0E6] text-[#0F172A] font-mono tabular-nums text-xs font-bold shrink-0 cursor-pointer transition-colors"
                aria-label={t(`View ${overflowCount} more photos`, `আরও ${overflowCount}টি ছবি দেখুন`)}
              >
                +{isBn ? toBengaliNumerals(String(overflowCount)) : overflowCount}
              </button>
            )}
          </div>
        )}
      </div>
    );
  }

  // Full manifest block for Local Pickup cards & Route Drawer
  return (
    <div className="rounded-xl border border-[#DCE0E6] bg-[#F6F4EF] p-3 sm:p-3.5 space-y-2.5 text-xs">
      {/* Unboxed order item summary row */}
      <div className="flex items-center flex-wrap gap-x-2 gap-y-0.5">
        <span className="font-bold text-[#0F172A]">{pickupKindLabel}</span>
        {garmentName && (
          <>
            <span className="text-[#94A3B8]" aria-hidden="true">·</span>
            <span className="font-semibold text-[#1E293B]">{garmentName}</span>
          </>
        )}
        <span className="text-[#94A3B8]" aria-hidden="true">·</span>
        <span className="font-mono tabular-nums font-bold text-[#0F172A]">{pcsLabel}</span>
        {securityBagCode && (
          <>
            <span className="text-[#94A3B8]" aria-hidden="true">·</span>
            <span className="font-mono tabular-nums text-[#334155] inline-flex items-center gap-1">
              <Tag className="w-3 h-3 text-[#475569]" />
              <span>{t('Bag', 'ব্যাগ')} {securityBagCode}</span>
            </span>
          </>
        )}
      </div>

      {/* Structured collection checklist rows */}
      <div className="space-y-1.5 text-[#334155]">
        {needsFabric && (
          <div className="flex items-start gap-2">
            <Scissors className="w-3.5 h-3.5 text-[#1E293B] shrink-0 mt-0.5" />
            <div className="min-w-0 leading-relaxed">
              <span className="font-semibold text-[#0F172A]">
                {t('Collect Fabric:', 'কাপড় সংগ্রহ:')}
              </span>{' '}
              {fabricLengthGaz !== null ? (
                <span className="font-mono tabular-nums font-bold text-[#0F172A]">
                  {formatGaz(fabricLengthGaz, isBn)} {t('Gaz', 'গজ')}
                </span>
              ) : (
                <span className="text-[#475569]">
                  {t('Customer fabric (verify length)', 'গ্রাহকের কাপড় (গজ যাচাই করুন)')}
                </span>
              )}
              {fabricType && (
                <>
                  <span className="text-[#94A3B8] mx-1.5" aria-hidden="true">·</span>
                  <span>{fabricType}</span>
                </>
              )}
              {fabricColor && (
                <>
                  <span className="text-[#94A3B8] mx-1.5" aria-hidden="true">·</span>
                  <span>{fabricColor}</span>
                </>
              )}
            </div>
          </div>
        )}

        {needsSample && (
          <div className="flex items-start gap-2">
            <Shirt className="w-3.5 h-3.5 text-[#1E293B] shrink-0 mt-0.5" />
            <div className="min-w-0 leading-relaxed">
              <span className="font-semibold text-[#0F172A]">
                {t('Collect Sample:', 'স্যাম্পল সংগ্রহ:')}
              </span>{' '}
              <span className="font-mono tabular-nums font-bold text-[#0F172A]">
                {samplePcsLabel}
              </span>
              {sampleTagNumber && (
                <>
                  <span className="text-[#94A3B8] mx-1.5" aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums text-[#1E293B]">
                    {t('Tag', 'ট্যাগ')} #{sampleTagNumber}
                  </span>
                </>
              )}
              {sampleDescription && (
                <>
                  <span className="text-[#94A3B8] mx-1.5" aria-hidden="true">·</span>
                  <span className="text-[#475569]">{sampleDescription}</span>
                </>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Customer pickup note */}
      {showNotes && (
        <p className="text-xs text-[#334155] border-t border-[#DCE0E6] pt-2 leading-relaxed">
          <strong className="text-[#0F172A]">{t('Note:', 'নোট:')}</strong> {fabricNotes}
        </p>
      )}

      {/* Customer uploaded photos (Own Fabric & Sample Garment thumbnails) */}
      {allPhotos.length > 0 && (
        <div className="border-t border-[#DCE0E6] pt-2.5 flex flex-wrap gap-x-5 gap-y-2.5">
          {fabricPhotoEntries.length > 0 && (
            <div className="space-y-1.5">
              <p className="text-[11px] font-semibold text-[#475569]">
                {t('Own Fabric Photos', 'নিজস্ব কাপড়ের ছবি')}{' '}
                <span className="font-mono tabular-nums">
                  ({isBn ? toBengaliNumerals(String(fabricPhotoEntries.length)) : fabricPhotoEntries.length})
                </span>
              </p>
              <div className="flex items-center flex-wrap gap-2">
                {fabricPhotoEntries.map(({ photo, globalIndex }) =>
                  renderThumbButton(photo, globalIndex)
                )}
              </div>
            </div>
          )}

          {samplePhotoEntries.length > 0 && (
            <div className="space-y-1.5">
              <p className="text-[11px] font-semibold text-[#475569]">
                {t('Sample Garment Photos', 'স্যাম্পল পোশাকের ছবি')}{' '}
                <span className="font-mono tabular-nums">
                  ({isBn ? toBengaliNumerals(String(samplePhotoEntries.length)) : samplePhotoEntries.length})
                </span>
              </p>
              <div className="flex items-center flex-wrap gap-2">
                {samplePhotoEntries.map(({ photo, globalIndex }) =>
                  renderThumbButton(photo, globalIndex)
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

interface PickupPhotoLightboxProps {
  state: PickupPhotoLightboxState | null;
  onClose: () => void;
  onChangeIndex: (nextIndex: number) => void;
}

export const PickupPhotoLightbox: React.FC<PickupPhotoLightboxProps> = ({
  state,
  onClose,
  onChangeIndex,
}) => {
  const { lang, t } = useTailor();
  const isBn = lang === 'bn';
  const [imageError, setImageError] = useState(false);

  const photos = state?.photos || [];
  const safeIndex = state
    ? Math.max(0, Math.min(state.index, Math.max(0, photos.length - 1)))
    : 0;
  const activePhoto = photos[safeIndex];

  useEffect(() => {
    setImageError(false);
  }, [activePhoto?.src]);

  useEffect(() => {
    if (!state || photos.length <= 1) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        onChangeIndex((safeIndex - 1 + photos.length) % photos.length);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        onChangeIndex((safeIndex + 1) % photos.length);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [state, safeIndex, photos.length, onChangeIndex]);

  if (!state || !activePhoto) return null;

  const canNavigate = photos.length > 1;
  const currentNum = isBn ? toBengaliNumerals(String(safeIndex + 1)) : String(safeIndex + 1);
  const totalNum = isBn ? toBengaliNumerals(String(photos.length)) : String(photos.length);

  return (
    <ViewportPortal onClose={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`${state.orderNumber} ${activePhoto.label}`}
        onClick={onClose}
        className="fixed inset-0 z-[70] bg-[#0F172A]/92 flex flex-col justify-between p-3 sm:p-5 select-none"
      >
        {/* Top bar */}
        <div
          onClick={(e) => e.stopPropagation()}
          className="flex items-center justify-between gap-3 max-w-4xl w-full mx-auto text-[#FCFBF8]"
        >
          <div className="min-w-0">
            <div className="flex items-center flex-wrap gap-x-2 gap-y-0.5 text-xs sm:text-sm">
              <span className="font-mono tabular-nums font-bold">{state.orderNumber}</span>
              <span className="text-[#94A3B8]" aria-hidden="true">·</span>
              <span className="font-medium text-[#E2E8F0] truncate">{activePhoto.label}</span>
              <span className="text-[#94A3B8]" aria-hidden="true">·</span>
              <span className="font-mono tabular-nums text-[#CBD5E1]">
                {currentNum} / {totalNum}
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label={t('Close photo preview', 'ছবির প্রিভিউ বন্ধ করুন')}
            className="min-w-[44px] min-h-[44px] rounded-xl bg-[#1E293B] hover:bg-[#334155] border border-[#475569] text-[#FCFBF8] flex items-center justify-center cursor-pointer shrink-0 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Centered Image + Prev/Next */}
        <div className="flex-1 min-h-0 flex items-center justify-center relative my-3">
          {canNavigate && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onChangeIndex((safeIndex - 1 + photos.length) % photos.length);
              }}
              aria-label={t('Previous photo', 'আগের ছবি')}
              className="min-w-[44px] min-h-[44px] rounded-xl bg-[#1E293B]/90 hover:bg-[#334155] border border-[#475569] text-[#FCFBF8] flex items-center justify-center cursor-pointer absolute left-1 sm:left-4 z-10 transition-colors"
            >
              <ChevronLeft className="w-5 h-5" />
            </button>
          )}

          <div
            onClick={(e) => e.stopPropagation()}
            className="max-w-[90vw] max-h-[74vh] flex items-center justify-center"
          >
            {imageError ? (
              <div className="rounded-2xl border border-[#475569] bg-[#1E293B] px-6 py-8 text-center text-[#E2E8F0] space-y-2">
                <ImageOff className="w-8 h-8 mx-auto text-[#94A3B8]" />
                <p className="text-sm font-semibold">
                  {t('Unable to load this photo', 'এই ছবিটি লোড করা যাচ্ছে না')}
                </p>
              </div>
            ) : (
              <img
                src={activePhoto.src}
                alt={activePhoto.label}
                referrerPolicy="no-referrer"
                onError={() => setImageError(true)}
                className="max-w-[90vw] max-h-[74vh] rounded-xl object-contain bg-[#0F172A] shadow-2xl"
              />
            )}
          </div>

          {canNavigate && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onChangeIndex((safeIndex + 1) % photos.length);
              }}
              aria-label={t('Next photo', 'পরের ছবি')}
              className="min-w-[44px] min-h-[44px] rounded-xl bg-[#1E293B]/90 hover:bg-[#334155] border border-[#475569] text-[#FCFBF8] flex items-center justify-center cursor-pointer absolute right-1 sm:right-4 z-10 transition-colors"
            >
              <ChevronRight className="w-5 h-5" />
            </button>
          )}
        </div>

        {/* Bottom thumbnail switcher for multi-photo orders */}
        {canNavigate ? (
          <div
            onClick={(e) => e.stopPropagation()}
            className="flex items-center justify-center gap-2 overflow-x-auto pb-1 max-w-3xl mx-auto"
          >
            {photos.map((photo, idx) => (
              <button
                key={`${photo.category}-${idx}`}
                type="button"
                onClick={() => onChangeIndex(idx)}
                aria-label={photo.label}
                className={`w-12 h-12 rounded-lg overflow-hidden border-2 shrink-0 cursor-pointer transition-opacity ${
                  idx === safeIndex
                    ? 'border-[#FCFBF8] opacity-100'
                    : 'border-transparent opacity-60 hover:opacity-90'
                }`}
              >
                <img
                  src={photo.src}
                  alt={photo.label}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              </button>
            ))}
          </div>
        ) : (
          <div className="h-2" />
        )}
      </div>
    </ViewportPortal>
  );
};
