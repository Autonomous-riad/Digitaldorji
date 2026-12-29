import React, { useState } from 'react';
import { Scissors, Quote, Star, MapPin } from 'lucide-react';
import { useTailor } from '../../context/TailorContext';
import {
  VERIFIED_TAILORS,
  VERIFIED_CUSTOMER_STORIES,
  TailorProfile,
  CustomerStory,
} from '../../data/verifiedSocialProof';
import { CardRadiusPreset } from '../../data/defaultHomepageConfig';
import { resolveCardRadiusClass } from '../../utils/surfaceStyles';
import { toBanglaNumber } from '../../utils/defaultPolicyContent';

interface VerifiedSocialProofProps {
  cardRadius?: CardRadiusPreset;
  headingFontStyle?: React.CSSProperties;
}

const AvatarOrPhoto: React.FC<{
  photo?: string;
  name: string;
  variant: 'tailor' | 'customer';
}> = ({ photo, name, variant }) => {
  const [failed, setFailed] = useState(false);
  const cleanPhoto = (photo || '').trim();
  const initials = name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() || '')
    .join('');

  if (cleanPhoto && !failed) {
    return (
      <img
        src={cleanPhoto}
        alt={name}
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className="w-14 h-14 sm:w-16 sm:h-16 rounded-xl object-cover border border-[#DCE0E6] shrink-0 bg-[#EFECE6]"
      />
    );
  }

  return (
    <div
      aria-hidden="true"
      className="w-14 h-14 sm:w-16 sm:h-16 rounded-xl border border-[#DCE0E6] bg-[#EFECE6] text-[#2C3A52] flex items-center justify-center shrink-0 font-bold text-base"
    >
      {initials || (variant === 'tailor' ? <Scissors className="w-5 h-5" /> : <Quote className="w-5 h-5" />)}
    </div>
  );
};

export const MeetYourTailorsSection: React.FC<VerifiedSocialProofProps> = ({
  cardRadius = 'lg',
  headingFontStyle,
}) => {
  const { t } = useTailor();
  const validTailors: TailorProfile[] = VERIFIED_TAILORS.filter(
    (entry) => Boolean(entry && entry.name && entry.name.trim())
  );

  // Strict empty-hide rule: never render empty or placeholder people
  if (validTailors.length === 0) return null;

  const radiusClass = resolveCardRadiusClass(cardRadius);

  return (
    <section
      aria-labelledby="meet-your-tailors-heading"
      className="space-y-4 sm:space-y-5"
    >
      <div className="text-center space-y-1">
        <h2
          id="meet-your-tailors-heading"
          style={headingFontStyle}
          className="text-lg sm:text-2xl lg:text-[28px] font-extrabold text-[#1E2530] tracking-tight [text-wrap:balance]"
        >
          {t('Meet Your Tailors', 'আমাদের দর্জিদের সাথে পরিচিত হোন')}
        </h2>
        <p className="text-xs sm:text-sm lg:text-[15px] text-[#434C5E] max-w-2xl mx-auto">
          {t(
            'The real craftspeople behind our workshop cutting, stitching, and fitting.',
            'আমাদের ওয়ার্কশপে কাটিং, সেলাই ও ফিটিংয়ের দায়িত্বে থাকা অভিজ্ঞ কারিগররা।'
          )}
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 lg:gap-5">
        {validTailors.map((tailor) => {
          const displayName = t(tailor.name, tailor.nameBn || tailor.name);
          const displayArea = t(tailor.area, tailor.areaBn || tailor.area);
          const displaySpecialty = t(tailor.specialty, tailor.specialtyBn || tailor.specialty);
          const displayGarment = tailor.garmentType
            ? t(tailor.garmentType, tailor.garmentTypeBn || tailor.garmentType)
            : '';
          const displayQuote = tailor.quote
            ? t(tailor.quote, tailor.quoteBn || tailor.quote)
            : '';
          const hasYears =
            typeof tailor.yearsOfExperience === 'number' &&
            Number.isFinite(tailor.yearsOfExperience) &&
            tailor.yearsOfExperience > 0;
          const hasRating =
            typeof tailor.rating === 'number' &&
            Number.isFinite(tailor.rating) &&
            tailor.rating > 0;

          return (
            <article
              key={tailor.id}
              className={`${radiusClass} border border-[#C5CBD4] bg-[#FCFBF8] p-4 sm:p-5 lg:p-6 shadow-xs flex flex-col justify-between gap-4`}
            >
              <div className="space-y-3">
                <div className="flex items-start gap-3.5">
                  <AvatarOrPhoto photo={tailor.photo} name={displayName} variant="tailor" />
                  <div className="min-w-0 space-y-1">
                    <h3
                      style={headingFontStyle}
                      className="text-base lg:text-lg font-bold text-[#1E2530] leading-snug"
                    >
                      {displayName}
                    </h3>
                    <p className="text-xs sm:text-[13px] font-semibold text-[#2C3A52]">
                      {displaySpecialty}
                    </p>
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[#434C5E]">
                      {displayArea && (
                        <span className="inline-flex items-center gap-1">
                          <MapPin className="w-3.5 h-3.5 shrink-0" />
                          <span>{displayArea}</span>
                        </span>
                      )}
                      {displayArea && hasYears && <span aria-hidden="true">·</span>}
                      {hasYears && (
                        <span className="font-mono tabular-nums">
                          {t(
                            `${tailor.yearsOfExperience} yrs experience`,
                            `${toBanglaNumber(tailor.yearsOfExperience)} বছরের অভিজ্ঞতা`
                          )}
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                {displayQuote && (
                  <p className="text-xs sm:text-sm text-[#434C5E] leading-relaxed">
                    “{displayQuote}”
                  </p>
                )}
              </div>

              {(displayGarment || hasRating) && (
                <div className="pt-3 border-t border-[#DCE0E6] flex flex-wrap items-center justify-between gap-2 text-xs text-[#434C5E]">
                  {displayGarment ? (
                    <span className="font-medium text-[#1E2530]">{displayGarment}</span>
                  ) : (
                    <span />
                  )}
                  {hasRating && (
                    <span className="inline-flex items-center gap-1 font-mono tabular-nums font-semibold text-[#1E2530]">
                      <Star className="w-3.5 h-3.5 text-amber-600 fill-amber-500" />
                      <span>
                        {t(
                          `${tailor.rating!.toFixed(1)} / 5`,
                          `${toBanglaNumber(tailor.rating!.toFixed(1))} / ৫`
                        )}
                      </span>
                    </span>
                  )}
                </div>
              )}
            </article>
          );
        })}
      </div>
    </section>
  );
};

export const CustomerStoriesSection: React.FC<VerifiedSocialProofProps> = ({
  cardRadius = 'lg',
  headingFontStyle,
}) => {
  const { t } = useTailor();
  const validStories: CustomerStory[] = VERIFIED_CUSTOMER_STORIES.filter(
    (entry) => Boolean(entry && entry.name && entry.name.trim() && entry.quote && entry.quote.trim())
  );

  // Strict empty-hide rule: never render empty or placeholder customer stories
  if (validStories.length === 0) return null;

  const radiusClass = resolveCardRadiusClass(cardRadius);

  return (
    <section
      aria-labelledby="customer-stories-heading"
      className="space-y-4 sm:space-y-5"
    >
      <div className="text-center space-y-1">
        <h2
          id="customer-stories-heading"
          style={headingFontStyle}
          className="text-lg sm:text-2xl lg:text-[28px] font-extrabold text-[#1E2530] tracking-tight [text-wrap:balance]"
        >
          {t('Customer Stories', 'গ্রাহকদের অভিজ্ঞতা')}
        </h2>
        <p className="text-xs sm:text-sm lg:text-[15px] text-[#434C5E] max-w-2xl mx-auto">
          {t(
            'Verified feedback shared by customers who ordered from our workshop.',
            'আমাদের ওয়ার্কশপ থেকে অর্ডার করা গ্রাহকদের বাস্তব অভিজ্ঞতা।'
          )}
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 lg:gap-5">
        {validStories.map((story) => {
          const displayName = t(story.name, story.nameBn || story.name);
          const displayArea = t(story.area, story.areaBn || story.area);
          const displayGarment = t(story.garmentType, story.garmentTypeBn || story.garmentType);
          const displaySpecialty = story.specialty
            ? t(story.specialty, story.specialtyBn || story.specialty)
            : '';
          const displayQuote = t(story.quote, story.quoteBn || story.quote);
          const hasRating =
            typeof story.rating === 'number' &&
            Number.isFinite(story.rating) &&
            story.rating > 0;
          const hasYears =
            typeof story.yearsOfExperience === 'number' &&
            Number.isFinite(story.yearsOfExperience) &&
            story.yearsOfExperience > 0;

          return (
            <article
              key={story.id}
              className={`${radiusClass} border border-[#C5CBD4] bg-[#FCFBF8] p-4 sm:p-5 lg:p-6 shadow-xs flex flex-col justify-between gap-4`}
            >
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2 text-xs text-[#434C5E]">
                  <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 min-w-0">
                    {displayGarment && (
                      <span className="font-semibold text-[#2C3A52]">{displayGarment}</span>
                    )}
                    {displayGarment && displaySpecialty && <span aria-hidden="true">·</span>}
                    {displaySpecialty && <span>{displaySpecialty}</span>}
                  </div>
                  {hasRating && (
                    <span className="inline-flex items-center gap-1 font-mono tabular-nums font-semibold text-[#1E2530] shrink-0">
                      <Star className="w-3.5 h-3.5 text-amber-600 fill-amber-500" />
                      <span>
                        {t(
                          `${story.rating!.toFixed(1)} / 5`,
                          `${toBanglaNumber(story.rating!.toFixed(1))} / ৫`
                        )}
                      </span>
                    </span>
                  )}
                </div>

                <p className="text-sm lg:text-[15px] text-[#1E2530] leading-relaxed">
                  “{displayQuote}”
                </p>
              </div>

              <div className="pt-3 border-t border-[#DCE0E6] flex items-center gap-3">
                {story.photo ? (
                  <AvatarOrPhoto photo={story.photo} name={displayName} variant="customer" />
                ) : null}
                <div className="min-w-0">
                  <p className="text-sm font-bold text-[#1E2530] truncate">{displayName}</p>
                  <div className="flex flex-wrap items-center gap-x-1.5 text-xs text-[#434C5E]">
                    {displayArea && <span>{displayArea}</span>}
                    {displayArea && hasYears && <span aria-hidden="true">·</span>}
                    {hasYears && (
                      <span className="font-mono tabular-nums">
                        {t(
                          `Customer for ${story.yearsOfExperience} yrs`,
                          `${toBanglaNumber(story.yearsOfExperience)} বছর ধরে গ্রাহক`
                        )}
                      </span>
                    )}
                  </div>
                </div>
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
};
