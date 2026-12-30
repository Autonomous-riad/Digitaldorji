import React from 'react';
import { useTailor } from '../../context/TailorContext';
import { useRouter } from '../../context/RouterContext';
import {
  Scissors,
  Sparkles,
  MapPin,
  ArrowLeft,
  Banknote,
  PackageSearch,
  Clock,
  Truck,
} from 'lucide-react';
import { CustomPolicyBody, usePolicyOverride } from './CustomPolicyContent';
import { extractLivePolicyFacts, toBanglaNumber } from '../../utils/defaultPolicyContent';
import { buildUnifiedStorePolicies } from '../../config/storePolicies';

export const AboutPage: React.FC = () => {
  const { t, lang, shopSettings, setActiveStep } = useTailor();
  const { goBack, canGoBack, navigate } = useRouter();
  const { hasCustomBody, customTitle, paragraphs } = usePolicyOverride('about');
  const f = extractLivePolicyFacts(shopSettings);
  const unifiedPolicy = buildUnifiedStorePolicies(lang, f.deliveryConfig, {
    radiusKm: f.radiusKm,
    alterationDays: f.alterationDays,
  });

  const handleOpenTracker = () => {
    setActiveStep('track_orders');
    navigate('/');
  };

  return (
    <div className="max-w-4xl lg:max-w-5xl mx-auto px-4 py-8 sm:py-12">
      <button
        type="button"
        onClick={() => goBack('/')}
        className="inline-flex items-center gap-2 text-xs lg:text-[14px] font-semibold text-[#434C5E] hover:text-[#1E2530] mb-6 cursor-pointer min-h-[40px]"
      >
        <ArrowLeft className="w-4 h-4" />
        <span>{canGoBack ? t('Back', 'ফিরে যান') : t('Back to Storefront', 'হোমপেজে ফিরে যান')}</span>
      </button>

      <div className="bg-[#FCFBF8] rounded-3xl border border-[#DCE0E6] shadow-xs p-6 sm:p-10 lg:p-12">
        <div className="flex items-center gap-3 lg:gap-4 mb-6 lg:mb-8">
          <div className="w-12 h-12 lg:w-14 lg:h-14 rounded-2xl bg-[#2C3A52] text-[#FCFBF8] flex items-center justify-center shrink-0 shadow-xs">
            <Scissors className="w-6 h-6 lg:w-7 lg:h-7" />
          </div>
          <div>
            <h1 className="text-xl sm:text-2xl lg:text-3xl font-bold font-serif-title text-[#1E2530]">
              {customTitle || t(`About ${f.shopName}`, `${f.shopName} সম্পর্কে`)}
            </h1>
            <p className="text-xs lg:text-[15px] text-[#434C5E] mt-1">
              {t('Modernizing Bangladesh’s Rich Tailoring Heritage Through Technology', 'ঐতিহ্যবাহী কারিগরি দক্ষতা ও আধুনিক প্রযুক্তির মেলবন্ধন')}
            </p>
          </div>
        </div>

        {hasCustomBody ? (
          <CustomPolicyBody paragraphs={paragraphs} />
        ) : (
        <div className="max-w-none text-sm lg:text-base text-[#334155] space-y-6 lg:space-y-8 leading-relaxed">
          <section className="space-y-3 lg:space-y-4">
            <h2 className="text-base sm:text-lg lg:text-xl font-bold text-[#1E2530] font-serif-title flex items-center gap-2">
              <Sparkles className="w-5 h-5 text-[#2C3A52]" />
              {t('Our Story & Vision', 'আমাদের গল্প ও লক্ষ্য')}
            </h2>
            <p>
              {t(
                'For generations, tailoring in Bangladesh has been an art form practiced by skilled craftsmen ("Ostad Dorji"). Yet, busy modern schedules make multiple trips to crowded tailoring shops difficult and time-consuming.',
                'বাংলাদেশে দর্জিবিদ্যা বহু বছর ধরে এক অনন্য শিল্পকলা। কিন্তু ব্যস্ত নাগরিক জীবনে যানজট ও ভিড় পেরিয়ে বারবার টেইলারিং দোকানে মাপ দেওয়া ও ট্রায়ালের জন্য যাওয়া একটি বড় ভোগান্তি।'
              )}
            </p>
            <p>
              {t(
                `${f.shopName} bridges this gap by bringing workshop tailoring directly to your doorstep. We collect your unstitched fabric in our ${f.radiusKm}km local service zone, craft garments to your saved digital measurements or sample cloth, and prepare standard custom orders in ${f.standardDays} days.`,
                `${f.shopName} সেই সমাধান তৈরি করেছে—দক্ষ কারিগরদের সেলাই সেবা সরাসরি আপনার দরজায় পৌঁছে দিচ্ছে। আমাদের লোকাল ${toBanglaNumber(f.radiusKm)} কি.মি. এলাকায় বাসা থেকে কাপড় সংগ্রহ, ডিজিটাল মাপ বা স্যাম্পল পোশাক অনুযায়ী কাটিং এবং সাধারণত ${toBanglaNumber(f.standardDays)} দিনে অর্ডার প্রস্তুত করা হয়।`
              )}
            </p>
          </section>

          <section aria-label={t('Verified service commitments', 'আমাদের প্রকৃত সেবাসমূহ')} className="space-y-3">
            <h2 className="text-base sm:text-lg lg:text-xl font-bold text-[#1E2530] font-serif-title">
              {t('What You Can Expect From Our Service', 'আমাদের সেবায় যা থাকছে')}
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 lg:gap-5">
              <div className="bg-[#F4F1EA] p-4 lg:p-5 rounded-2xl border border-[#DCE0E6] space-y-2">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-[#2C3A52] text-[#FCFBF8] flex items-center justify-center shrink-0">
                    <Truck className="w-5 h-5" />
                  </div>
                  <h3 className="text-sm sm:text-base font-bold text-[#1E2530]">
                    {t('Doorstep Fabric Pickup & Measurement', 'বাসা থেকে কাপড় ও মাপ সংগ্রহ')}
                  </h3>
                </div>
                <p className="text-xs sm:text-sm text-[#434C5E] leading-relaxed">
                  {unifiedPolicy.ownFabricLocalZoneFull}{' '}
                  {t(`(${f.zoneListEn}), plus nationwide courier shipping.`, `(${f.zoneListBn}), সাথে সারাদেশে কুরিয়ার সুবিধা।`)}
                </p>
              </div>

              <div className="bg-[#F4F1EA] p-4 lg:p-5 rounded-2xl border border-[#DCE0E6] space-y-2">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-[#2C3A52] text-[#FCFBF8] flex items-center justify-center shrink-0">
                    <Banknote className="w-5 h-5" />
                  </div>
                  <h3 className="text-sm sm:text-base font-bold text-[#1E2530]">
                    {t('Cash on Delivery & Guest Checkout', 'ক্যাশ অন ডেলিভারি ও গেস্ট চেকআউট')}
                  </h3>
                </div>
                <p className="text-xs sm:text-sm text-[#434C5E] leading-relaxed">
                  {t(
                    'Place custom or ready-made orders without creating an account, with Cash on Delivery in eligible districts and online payment options.',
                    'অ্যাকাউন্ট ছাড়াই সরাসরি অর্ডার করার সুবিধা, সাথে নির্বাচিত জেলায় ক্যাশ অন ডেলিভারি ও অনলাইন পেমেন্ট ব্যবস্থা।'
                  )}
                </p>
              </div>

              <div className="bg-[#F4F1EA] p-4 lg:p-5 rounded-2xl border border-[#DCE0E6] space-y-2">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-[#2C3A52] text-[#FCFBF8] flex items-center justify-center shrink-0">
                    <PackageSearch className="w-5 h-5" />
                  </div>
                  <h3 className="text-sm sm:text-base font-bold text-[#1E2530]">
                    {t('Order Tracking Without Login', 'লগইন ছাড়াই অর্ডার ট্র্যাকিং')}
                  </h3>
                </div>
                <p className="text-xs sm:text-sm text-[#434C5E] leading-relaxed">
                  {t(
                    'Follow every stage from fabric pickup and cutting to delivery anytime using just your order number.',
                    'লগইন ছাড়াই শুধুমাত্র অর্ডার নম্বর দিয়ে কাপড় সংগ্রহ, কাটিং, সেলাই ও ডেলিভারির প্রতিটি ধাপ লাইভ দেখুন।'
                  )}
                </p>
                <button
                  type="button"
                  onClick={handleOpenTracker}
                  className="text-xs sm:text-sm font-bold text-[#2C3A52] hover:underline cursor-pointer min-h-[36px] inline-flex items-center"
                >
                  {t('Open Order Tracker →', 'অর্ডার ট্র্যাক করুন →')}
                </button>
              </div>

              <div className="bg-[#F4F1EA] p-4 lg:p-5 rounded-2xl border border-[#DCE0E6] space-y-2">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-[#2C3A52] text-[#FCFBF8] flex items-center justify-center shrink-0">
                    <Clock className="w-5 h-5" />
                  </div>
                  <h3 className="text-sm sm:text-base font-bold text-[#1E2530]">
                    {t('Service Hours & Alteration Policy', 'সার্ভিস সময়সূচি ও অলটারেশন নীতিমালা')}
                  </h3>
                </div>
                <p className="text-xs sm:text-sm text-[#434C5E] leading-relaxed">
                  {t(
                    `Open ${f.hoursEn}. Standard custom orders take ${f.standardDays} days. ${unifiedPolicy.customAlterationShort}. ${unifiedPolicy.readyMadeExchangeShort}.`,
                    `সময়সূচি: ${f.hoursBn}। সাধারণত ${toBanglaNumber(f.standardDays)} দিনে কাস্টম অর্ডার প্রস্তুত হয়। ${unifiedPolicy.customAlterationShort}। ${unifiedPolicy.readyMadeExchangeShort}।`
                  )}
                </p>
              </div>
            </div>
          </section>

          <section className="space-y-3 lg:space-y-4">
            <h2 className="text-base sm:text-lg lg:text-xl font-bold text-[#1E2530] font-serif-title flex items-center gap-2">
              <MapPin className="w-5 h-5 text-[#2C3A52]" />
              {f.contact.hasSeparateShowroom
                ? t('Our Workshop & Shop Locations', 'আমাদের কারখানা ও শপের ঠিকানা')
                : t('Our Workshop & Shop', 'আমাদের কারখানা ও শপ')}
            </h2>
            <p>
              {t(
                `${f.contact.hasSeparateShowroom ? f.address : `Our workshop is located at ${f.address}`}. We provide direct rider pickup and delivery across ${f.zoneListEn} (${f.radiusKm}km local zone) and ship nationwide across Bangladesh. Visit or call us at `,
                `${f.contact.hasSeparateShowroom ? f.addressBn : `আমাদের ঠিকানা: ${f.addressBn}`}। আমরা ${f.zoneListBn} (${toBanglaNumber(f.radiusKm)} কি.মি. লোকাল জোন)-এ নিজস্ব রাইডার দিয়ে পিকআপ-ডেলিভারি এবং সারাদেশে কুরিয়ার সেবা দিয়ে থাকি। যোগাযোগ: `
              )}
              {f.contact.phoneTelHref ? (
                <a href={f.contact.phoneTelHref} className="font-mono font-bold text-[#2C3A52] underline tabular-nums">
                  {f.hotline}
                </a>
              ) : (
                <span className="font-mono font-bold tabular-nums">{f.hotline}</span>
              )}
              {` (${t(f.hoursEn, f.hoursBn)}).`}
            </p>
          </section>
        </div>
        )}
      </div>
    </div>
  );
};
