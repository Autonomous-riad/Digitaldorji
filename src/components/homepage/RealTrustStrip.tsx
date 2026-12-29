import React from 'react';
import {
  MapPin,
  Banknote,
  UserCheck,
  PackageSearch,
  Clock,
} from 'lucide-react';
import { useTailor } from '../../context/TailorContext';
import { CardRadiusPreset } from '../../data/defaultHomepageConfig';
import { resolveCardRadiusClass } from '../../utils/surfaceStyles';
import { extractLivePolicyFacts, toBanglaNumber } from '../../utils/defaultPolicyContent';

interface RealTrustStripProps {
  cardRadius?: CardRadiusPreset;
  headingFontStyle?: React.CSSProperties;
  onTrackOrder?: () => void;
  previewMode?: boolean;
}

export const RealTrustStrip: React.FC<RealTrustStripProps> = ({
  cardRadius = 'lg',
  headingFontStyle,
  onTrackOrder,
  previewMode = false,
}) => {
  const { t, shopSettings } = useTailor();
  const radiusClass = resolveCardRadiusClass(cardRadius);
  const f = extractLivePolicyFacts(shopSettings);

  const enabledZones = Array.isArray(shopSettings?.freePickupZones)
    ? shopSettings.freePickupZones.filter((z) => z && z.enabled !== false)
    : [];

  const shortZonesEn =
    enabledZones.length > 0
      ? enabledZones
          .slice(0, 3)
          .map((z) => z.nameEn || z.nameBn)
          .filter(Boolean)
          .join(', ') + (enabledZones.length > 3 ? ` +${enabledZones.length - 3} areas` : '')
      : `${f.radiusKm} km local service areas`;

  const shortZonesBn =
    enabledZones.length > 0
      ? enabledZones
          .slice(0, 3)
          .map((z) => z.nameBn || z.nameEn)
          .filter(Boolean)
          .join(', ') +
        (enabledZones.length > 3 ? ` ও আরও ${toBanglaNumber(enabledZones.length - 3)}টি এলাকা` : '')
      : `${toBanglaNumber(f.radiusKm)} কি.মি. লোকাল সার্ভিস এলাকা`;

  const items = [
    {
      id: 'doorstep_pickup',
      icon: MapPin,
      titleEn: 'Doorstep Pickup & Measurements',
      titleBn: 'বাসা থেকে কাপড় ও মাপ সংগ্রহ',
      detailEn: shortZonesEn,
      detailBn: shortZonesBn,
      actionable: false,
    },
    {
      id: 'cod',
      icon: Banknote,
      titleEn: 'Cash on Delivery',
      titleBn: 'ক্যাশ অন ডেলিভারি',
      detailEn: 'Pay at handover in eligible areas',
      detailBn: 'নির্বাচিত এলাকায় হাতে পেয়ে পেমেন্ট',
      actionable: false,
    },
    {
      id: 'guest_checkout',
      icon: UserCheck,
      titleEn: 'Guest Checkout',
      titleBn: 'অ্যাকাউন্ট ছাড়াই অর্ডার',
      detailEn: 'Place orders without signing up',
      detailBn: 'লগইন ছাড়াই সরাসরি চেকআউট সুবিধা',
      actionable: false,
    },
    {
      id: 'no_login_tracking',
      icon: PackageSearch,
      titleEn: 'Track Without Login',
      titleBn: 'লগইন ছাড়াই অর্ডার ট্র্যাকিং',
      detailEn: 'Live stage updates by order ID',
      detailBn: 'অর্ডার নম্বর দিয়ে লাইভ আপডেট দেখুন',
      actionable: Boolean(onTrackOrder && !previewMode),
    },
    {
      id: 'service_hours',
      icon: Clock,
      titleEn: 'Service Hours',
      titleBn: 'সার্ভিস সময়সূচি',
      detailEn: f.hoursEn,
      detailBn: f.hoursBn,
      actionable: false,
    },
  ];

  return (
    <section
      aria-label={t('Verified service features', 'আমাদের সেবার সুবিধাসমূহ')}
      className={`${radiusClass} border border-[#DCE0E6] bg-[#FCFBF8] px-3 py-3 sm:px-5 sm:py-4 lg:px-6 lg:py-4.5 shadow-2xs`}
    >
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5 sm:gap-3 lg:gap-4">
        {items.map((item) => {
          const Icon = item.icon;
          const content = (
            <div className="flex items-start gap-2.5 lg:gap-3 min-w-0">
              <div className="w-8 h-8 lg:w-9 lg:h-9 rounded-lg bg-[#EFECE6] text-[#2C3A52] flex items-center justify-center shrink-0 mt-0.5">
                <Icon className="w-4 h-4 lg:w-4.5 lg:h-4.5" />
              </div>
              <div className="min-w-0">
                <p
                  style={headingFontStyle}
                  className="text-xs sm:text-[13px] lg:text-[13.5px] font-bold text-[#1E2530] leading-snug"
                >
                  {t(item.titleEn, item.titleBn)}
                </p>
                <p className="text-[11px] sm:text-xs text-[#434C5E] leading-snug mt-0.5 line-clamp-2">
                  {t(item.detailEn, item.detailBn)}
                </p>
              </div>
            </div>
          );

          if (item.actionable && onTrackOrder) {
            return (
              <button
                key={item.id}
                type="button"
                onClick={onTrackOrder}
                className="text-left rounded-xl px-2 py-1.5 -mx-2 -my-1.5 sm:m-0 sm:px-2.5 sm:py-2 min-h-[44px] hover:bg-[#F4F1EA] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2C3A52]/30"
              >
                {content}
              </button>
            );
          }

          return (
            <div
              key={item.id}
              className="rounded-xl px-0.5 py-1 sm:px-1 sm:py-1.5 min-h-[44px] flex items-center"
            >
              {content}
            </div>
          );
        })}
      </div>
    </section>
  );
};
