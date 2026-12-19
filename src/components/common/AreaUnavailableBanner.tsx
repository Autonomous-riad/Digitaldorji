import React from 'react';
import { Ban } from 'lucide-react';
import type { AreaAvailabilityResult } from '../../utils/areaAvailability';

interface AreaUnavailableBannerProps {
  result: AreaAvailabilityResult;
  lang: 'en' | 'bn';
  contextLabelEn?: string;
  contextLabelBn?: string;
  compact?: boolean;
  className?: string;
}

export const AreaUnavailableBanner: React.FC<AreaUnavailableBannerProps> = ({
  result,
  lang,
  contextLabelEn,
  contextLabelBn,
  compact = false,
  className = '',
}) => {
  if (result.allowed) return null;

  const isBn = lang === 'bn';
  const areaLabel = isBn ? result.areaLabelBn || result.areaLabelEn : result.areaLabelEn;
  const heading = isBn
    ? contextLabelBn
      ? `${contextLabelBn} — সার্ভিস বন্ধ রয়েছে`
      : 'এই এলাকায় সার্ভিস বর্তমানে বন্ধ'
    : contextLabelEn
    ? `${contextLabelEn} — Service Unavailable`
    : 'Service Currently Unavailable in This Area';

  const message = isBn ? result.messageBn : result.messageEn;

  return (
    <div
      role="alert"
      data-testid="area-unavailable-banner"
      className={`rounded-xl border border-red-200 bg-red-50 text-red-900 ${
        compact ? 'px-3 py-2.5' : 'px-3.5 py-3'
      } ${className}`}
    >
      <div className="flex items-start gap-2.5">
        <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-red-100 text-red-700">
          <Ban className="h-3.5 w-3.5" />
        </span>
        <div className="min-w-0 flex-1">
          <p className={`${compact ? 'text-xs' : 'text-[13px]'} font-bold leading-snug text-red-900`}>
            {heading}
            {areaLabel ? (
              <span className="ml-1.5 inline-block rounded bg-red-100/90 px-1.5 py-0.5 text-[11px] font-semibold text-red-800">
                {areaLabel}
              </span>
            ) : null}
          </p>
          <p className={`${compact ? 'text-[11px]' : 'text-xs'} mt-1 leading-relaxed text-red-800`}>
            {message}
          </p>
        </div>
      </div>
    </div>
  );
};
