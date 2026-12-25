import React from 'react';
import { useTailor } from '../../context/TailorContext';
import { useRouter } from '../../context/RouterContext';
import { Scissors, Award, Users, Sparkles, MapPin, CheckCircle, ArrowLeft } from 'lucide-react';
import { CustomPolicyBody, usePolicyOverride } from './CustomPolicyContent';

export const AboutPage: React.FC = () => {
  const { t } = useTailor();
  const { goBack, canGoBack } = useRouter();
  const { hasCustomBody, customTitle, paragraphs } = usePolicyOverride('about');

  return (
    <div className="max-w-4xl lg:max-w-5xl mx-auto px-4 py-8 sm:py-12">
      <button
        onClick={() => goBack('/')}
        className="inline-flex items-center gap-2 text-xs lg:text-[14px] font-semibold text-purple-900/70 hover:text-purple-950 mb-6 cursor-pointer"
      >
        <ArrowLeft className="w-4 h-4" />
        <span>{canGoBack ? t('Back', 'ফিরে যান') : t('Back to Storefront', 'হোমপেজে ফিরে যান')}</span>
      </button>

      <div className="bg-white rounded-3xl border border-purple-100 shadow-sm p-6 sm:p-10 lg:p-12">
        <div className="flex items-center gap-3 lg:gap-4 mb-6 lg:mb-8">
          <div className="w-12 h-12 lg:w-14 lg:h-14 rounded-2xl bg-purple-950 text-orange-400 flex items-center justify-center shrink-0 shadow-sm">
            <Scissors className="w-6 h-6 lg:w-7 lg:h-7" />
          </div>
          <div>
            <h1 className="text-xl sm:text-2xl lg:text-3xl font-bold font-serif-title text-purple-950">
              {customTitle || t('About Digital Dorji', 'ডিজিটাল দর্জি সম্পর্কে')}
            </h1>
            <p className="text-xs lg:text-[15px] text-purple-950/65 mt-1">
              {t('Modernizing Bangladesh’s Rich Tailoring Heritage Through Technology', 'ঐতিহ্যবাহী কারিগরি দক্ষতা ও আধুনিক প্রযুক্তির মেলবন্ধন')}
            </p>
          </div>
        </div>

        {hasCustomBody ? (
          <CustomPolicyBody paragraphs={paragraphs} />
        ) : (
        <div className="prose prose-purple max-w-none text-sm lg:text-base text-purple-950/85 space-y-6 lg:space-y-8 leading-relaxed">
          <section className="space-y-3 lg:space-y-4">
            <h2 className="text-base sm:text-lg lg:text-xl font-bold text-purple-950 font-serif-title flex items-center gap-2">
              <Sparkles className="w-5 h-5 text-orange-600" />
              {t('Our Story & Vision', 'আমাদের গল্প ও লক্ষ্য')}
            </h2>
            <p>
              {t(
                'For generations, tailoring in Bangladesh has been an art form practiced by master craftsmen ("Ostad Dorji"). Yet, busy modern lifestyles made multiple trips to crowded tailoring markets (Elephant Road, Islampur, New Market) difficult and time-consuming.',
                'বাংলাদেশে দর্জিবিদ্যা বহু বছর ধরে এক অনন্য শিল্পকলা। কিন্তু ব্যস্ত নাগরিক জীবনে ট্রাফিকের চাপ পেরিয়ে বারবার টেইলারিং দোকানে মাপ দেওয়া ও ট্রায়ালের জন্য যাওয়া একটি বড় ভোগান্তি।'
              )}
            </p>
            <p>
              {t(
                'Digital Dorji was born to bridge this gap: bringing master tailor expertise directly to your doorstep. We pick up your unstitched fabric from your home or office, precisely digitize your bespoke measurements, hand-cut and stitch with master artisans, and deliver perfectly tailored garments back to your hands.',
                'ডিজিটাল দর্জি সেই সমাধান তৈরি করেছে—ঐতিহ্যবাহী সেরা কারিগরদের দক্ষতা সরাসরি আপনার দরজায় পৌঁছে দিচ্ছে। আপনার বাসা থেকে কাপড় সংগ্রহ, অনলাইন ডিজিটাল মেজারমেন্ট প্রসেসিং, মাস্টার কাটিং এবং ৪ দিনে পারফেক্ট ফিটিংসহ হোম ডেলিভারি নিশ্চিত করছি আমরা।'
              )}
            </p>
          </section>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 lg:gap-6 my-6 lg:my-8">
            <div className="bg-purple-50 p-4 lg:p-6 rounded-2xl border border-purple-200/80 text-center">
              <div className="w-10 h-10 lg:w-12 lg:h-12 mx-auto rounded-xl bg-purple-950 text-white flex items-center justify-center mb-2 lg:mb-3">
                <Users className="w-5 h-5 lg:w-6 lg:h-6" />
              </div>
              <p className="text-lg lg:text-xl font-bold font-serif-title text-purple-950">35+ Master Dorjis</p>
              <p className="text-xs lg:text-[14.5px] lg:leading-relaxed text-purple-950/75 lg:mt-1">{t('Veteran cutting masters & pattern makers', 'অভিজ্ঞ মাস্টার কারিগর ও কাটিং স্পেশালিস্ট')}</p>
            </div>

            <div className="bg-purple-50 p-4 lg:p-6 rounded-2xl border border-purple-200/80 text-center">
              <div className="w-10 h-10 lg:w-12 lg:h-12 mx-auto rounded-xl bg-orange-700 text-white flex items-center justify-center mb-2 lg:mb-3">
                <Award className="w-5 h-5 lg:w-6 lg:h-6" />
              </div>
              <p className="text-lg lg:text-xl font-bold font-serif-title text-purple-950">12,500+ Garments</p>
              <p className="text-xs lg:text-[14.5px] lg:leading-relaxed text-purple-950/75 lg:mt-1">{t('Crafted with 99.4% first-time fit satisfaction', '৯৯.৪% নিখুঁত ফিটিং সন্তুষ্টির সাথে তৈরি')}</p>
            </div>

            <div className="bg-purple-50 p-4 lg:p-6 rounded-2xl border border-purple-200/80 text-center">
              <div className="w-10 h-10 lg:w-12 lg:h-12 mx-auto rounded-xl bg-emerald-700 text-white flex items-center justify-center mb-2 lg:mb-3">
                <CheckCircle className="w-5 h-5 lg:w-6 lg:h-6" />
              </div>
              <p className="text-lg lg:text-xl font-bold font-serif-title text-purple-950">100% Guaranteed</p>
              <p className="text-xs lg:text-[14.5px] lg:leading-relaxed text-purple-950/75 lg:mt-1">{t('Free 7-day alteration at your doorstep', '৭ দিনের ফ্রি হোম অলটারেশন নিশ্চয়তা')}</p>
            </div>
          </div>

          <section className="space-y-3 lg:space-y-4">
            <h2 className="text-base sm:text-lg lg:text-xl font-bold text-purple-950 font-serif-title flex items-center gap-2">
              <MapPin className="w-5 h-5 text-orange-600" />
              {t('Our Central Atelier & Craftsmanship Hub', 'আমাদের কেন্দ্রীয় কারখানা ও স্টুডিও')}
            </h2>
            <p>
              {t(
                'Our central workshop is equipped with industrial Japanese Juki precision machines, steam-press stations, and temperature-controlled fabric storage. Located in Elephant Road and Dhanmondi, Dhaka, we invite clients to experience the next era of bespoke tailoring.',
                'আমাদের কেন্দ্রীয় কারখানায় রয়েছে জাপানি জুকি হেভি ডিউটি মেশিন, প্রফেশনাল স্টিম-প্রেস এবং আর্দ্রতামুক্ত ফেব্রিক স্টোরেজ। এলিফ্যান্ট রোড ও ধানমন্ডি হাব থেকে আমরা পুরো ঢাকাসহ সারাদেশে সেবা দিয়ে যাচ্ছি।'
              )}
            </p>
          </section>
        </div>
        )}
      </div>
    </div>
  );
};
