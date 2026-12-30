import React from 'react';
import { useTailor } from '../../context/TailorContext';
import { useRouter } from '../../context/RouterContext';
import { FileCheck, Scissors, Truck, AlertTriangle, Scale, ArrowLeft } from 'lucide-react';
import { CustomPolicyBody, usePolicyOverride } from './CustomPolicyContent';
import { extractLivePolicyFacts, toBanglaNumber } from '../../utils/defaultPolicyContent';
import { buildUnifiedStorePolicies } from '../../config/storePolicies';

export const TermsOfService: React.FC = () => {
  const { t, lang, shopSettings } = useTailor();
  const { goBack, canGoBack } = useRouter();
  const { hasCustomBody, customTitle, paragraphs } = usePolicyOverride('terms');
  const f = extractLivePolicyFacts(shopSettings);
  const unifiedPolicy = buildUnifiedStorePolicies(lang, f.deliveryConfig, {
    radiusKm: f.radiusKm,
    alterationDays: f.alterationDays,
  });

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
            <Scale className="w-6 h-6 lg:w-7 lg:h-7" />
          </div>
          <div>
            <h1 className="text-xl sm:text-2xl lg:text-3xl font-bold font-serif-title text-purple-950">
              {customTitle || t('Terms & Conditions', 'ব্যবহারের শর্তাবলি')}
            </h1>
            <p className="text-xs lg:text-[15px] text-purple-950/65 mt-1">
              {t('Bespoke Tailoring Contract & Service Rules in Bangladesh', 'ডোরস্টেপ টেইলারিং ও সেলাই চুক্তিনামা')}
            </p>
          </div>
        </div>

        {hasCustomBody ? (
          <CustomPolicyBody paragraphs={paragraphs} />
        ) : (
        <div className="prose prose-purple max-w-none text-sm lg:text-base text-purple-950/85 space-y-6 lg:space-y-8 leading-relaxed">
          <section className="space-y-2 lg:space-y-3">
            <h2 className="text-base sm:text-lg lg:text-xl font-bold text-purple-950 font-serif-title flex items-center gap-2">
              <Scissors className="w-4 h-4 lg:w-5 lg:h-5 text-orange-600" />
              {t('1. Bespoke Tailoring & Ready-Made Services', '১. কাস্টম টেইলারিং ও রেডিমেড সেবা')}
            </h2>
            <p>
              {t(
                `${f.shopName} provides custom artisan tailoring services for traditional and western garments, alongside ready-made apparel. Each custom order is crafted according to client-submitted digital measurements or a verified sample garment.`,
                `${f.shopName} গ্রাহকদের চাহিদা অনুযায়ী পাঞ্জাবি, শার্ট, প্যান্ট, স্যুট, শেরওয়ানি ও থ্রি-পিসসহ সকল পোশাক হস্তনির্মিত দক্ষতায় সেলাই এবং রেডিমেড পোশাক সরবরাহ করে। গ্রাহকের প্রদত্ত মাপ অথবা স্যাম্পল পোশাক অনুযায়ী নিখুঁত কাটিং করা হয়।`
              )}
            </p>
          </section>

          <section className="space-y-2 lg:space-y-3">
            <h2 className="text-base sm:text-lg lg:text-xl font-bold text-purple-950 font-serif-title flex items-center gap-2">
              <Truck className="w-4 h-4 lg:w-5 lg:h-5 text-orange-600" />
              {t('2. Doorstep Fabric Pickup & Custody', '২. ডোরস্টেপ ফ্যাব্রিক সংগ্রহ ও দায়বদ্ধতা')}
            </h2>
            <ul className="list-disc pl-5 space-y-1 lg:space-y-2">
              <li>{t('Our verified local rider records your fabric handover and updates your live tracking status upon collection.', 'আমাদের অনুমোদিত রাইডার কাপড় সংগ্রহের সাথে সাথে অর্ডার রেকর্ড ও লাইভ ট্র্যাকিং আপডেট নিশ্চিত করবে।')}</li>
              <li>{t('Customers are responsible for ensuring adequate fabric yardage as prescribed per garment type (e.g., 2.75 yards for standard Panjabi, 4.5 yards for Three-Piece).', 'পোশাকের ধরন অনুযায়ী প্রয়োজনীয় পরিমাণ কাপড় (যেমন পাঞ্জাবির জন্য ২.৭৫ গজ, থ্রি-পিসের জন্য ৪.৫ গজ) নিশ্চিত করা গ্রাহকের দায়িত্ব।')}</li>
              <li>{t(`${f.shopName} takes full care and responsibility for customer fabrics while in our workshop custody.`, `আমাদের কারখানায় থাকা অবস্থায় গ্রাহকের কাপড়ের সুরক্ষা ও দায়ভার ${f.shopName} বহন করে।`)}</li>
            </ul>
          </section>

          <section className="space-y-2 lg:space-y-3">
            <h2 className="text-base sm:text-lg lg:text-xl font-bold text-purple-950 font-serif-title flex items-center gap-2">
              <FileCheck className="w-4 h-4 lg:w-5 lg:h-5 text-orange-600" />
              {t('3. Turnaround Timelines & Delivery', '৩. ডেলিভারি সময়সীমা')}
            </h2>
            <p>
              {t(
                `Standard tailoring is completed within ${f.standardDays} days from fabric receipt at our workshop (${f.contact.workshopAddressEn}). Delivery timing for districts outside Chattogram includes standard nationwide courier transit.`,
                `আমাদের ওয়ার্কশপে (${f.contact.workshopAddressBn}) কাপড় পৌঁছানোর পর সাধারণত ${toBanglaNumber(f.standardDays)} দিনে স্ট্যান্ডার্ড ডেলিভারি প্রস্তুত হয়। চট্টগ্রামের বাইরের জেলাগুলোতে কুরিয়ারের সাধারণ সময় যুক্ত হয়।`
              )}
            </p>
          </section>

          <section className="space-y-2 lg:space-y-3">
            <h2 className="text-base sm:text-lg lg:text-xl font-bold text-purple-950 font-serif-title flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 lg:w-5 lg:h-5 text-orange-600" />
              {t('4. Payment & Cancellation', '৪. পেমেন্ট ও অর্ডার বাতিল')}
            </h2>
            <p>
              {t(
                `Payments are accepted via Cash on Delivery (in eligible districts) and online payment (bKash, Nagad, cards) or verified manual bKash/Nagad advance when enabled. Shop-Fabric orders require a ${f.advancePercent}% advance (or full online payment outside COD zones) to begin cutting. `,
                `নির্ধারিত জেলায় ক্যাশ অন ডেলিভারি (COD), অনলাইন পেমেন্ট (বিকাশ, নগদ, কার্ড) এবং চালু থাকলে যাচাইকৃত ম্যানুয়াল বিকাশ/নগদ অগ্রিমের মাধ্যমে বিল পরিশোধ করা যায়। শপ ফ্যাব্রিক অর্ডারে কাটিং শুরুর জন্য ${toBanglaNumber(f.advancePercent)}% অগ্রিম পেমেন্ট প্রযোজ্য। `
              )}
              {unifiedPolicy.cancellationFull} {unifiedPolicy.prepaidRefundFull} {unifiedPolicy.customAlterationShort}. {unifiedPolicy.readyMadeExchangeShort}.{' '}
              {t('Support: ', 'সহায়তা: ')}
              {f.contact.phoneTelHref ? (
                <a href={f.contact.phoneTelHref} className="font-mono font-semibold text-purple-950 underline tabular-nums">
                  {f.hotline}
                </a>
              ) : (
                <span className="font-mono tabular-nums">{f.hotline}</span>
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
