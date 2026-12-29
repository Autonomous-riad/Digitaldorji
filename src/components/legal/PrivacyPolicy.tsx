import React from 'react';
import { useTailor } from '../../context/TailorContext';
import { useRouter } from '../../context/RouterContext';
import { ShieldCheck, Lock, Eye, FileText, Phone, Mail, ArrowLeft } from 'lucide-react';
import { CustomPolicyBody, usePolicyOverride } from './CustomPolicyContent';
import { extractLivePolicyFacts } from '../../utils/defaultPolicyContent';

export const PrivacyPolicy: React.FC = () => {
  const { t, shopSettings } = useTailor();
  const { goBack, canGoBack } = useRouter();
  const { hasCustomBody, customTitle, paragraphs } = usePolicyOverride('privacy');
  const f = extractLivePolicyFacts(shopSettings);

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
            <ShieldCheck className="w-6 h-6 lg:w-7 lg:h-7" />
          </div>
          <div>
            <h1 className="text-xl sm:text-2xl lg:text-3xl font-bold font-serif-title text-purple-950">
              {customTitle || t('Privacy Policy', 'গোপনীয়তা নীতিমালা')}
            </h1>
            <p className="text-xs lg:text-[15px] text-purple-950/65 mt-1">
              {t('Bangladesh Consumer Protection & Customer Privacy Standards', 'বাংলাদেশ ভোক্তা অধিকার ও গ্রাহক তথ্য সুরক্ষা অনুযায়ী প্রযোজ্য')}
            </p>
          </div>
        </div>

        {hasCustomBody ? (
          <CustomPolicyBody paragraphs={paragraphs} />
        ) : (
        <div className="prose prose-purple max-w-none text-sm lg:text-base text-purple-950/85 space-y-6 lg:space-y-8 leading-relaxed">
          <section className="space-y-2 lg:space-y-3">
            <h2 className="text-base sm:text-lg lg:text-xl font-bold text-purple-950 font-serif-title flex items-center gap-2">
              <Lock className="w-4 h-4 lg:w-5 lg:h-5 text-orange-600" />
              {t('1. Introduction & Scope', '১. ভূমিকা ও পরিধি')}
            </h2>
            <p>
              {t(
                `${f.shopName} ("we", "our", or "us") operates this online bespoke tailoring and apparel platform. We respect your privacy and are committed to protecting your personal data, body measurement profiles, contact details, and delivery addresses.`,
                `${f.shopName} ("আমরা", "আমাদের") আপনার ব্যক্তিগত তথ্য, শারীরিক মাপের প্রোফাইল, মোবাইল নম্বর এবং ডেলিভারি ঠিকানার সর্বোচ্চ সুরক্ষা দিতে অঙ্গীকারবদ্ধ।`
              )}
            </p>
          </section>

          <section className="space-y-2 lg:space-y-3">
            <h2 className="text-base sm:text-lg lg:text-xl font-bold text-purple-950 font-serif-title flex items-center gap-2">
              <Eye className="w-4 h-4 lg:w-5 lg:h-5 text-orange-600" />
              {t('2. Information We Collect', '২. সংগৃহীত তথ্যাবলী')}
            </h2>
            <ul className="list-disc pl-5 space-y-1 lg:space-y-2">
              <li><strong>{t('Identity & Contact Details:', 'পরিচয় ও যোগাযোগ তথ্য:')}</strong> {t('Name, verified Bangladesh mobile number (01X-XXXXXXXX), optional email address.', 'নাম, ভেরিফায়েড মোবাইল নম্বর, ঐচ্ছিক ইমেইল ঠিকানা।')}</li>
              <li><strong>{t('Bespoke Measurement Profiles:', 'টেইলারিং মাপের প্রোফাইল:')}</strong> {t('Chest, shoulder, sleeve length, collar, waist, garment lengths, and custom tailoring notes.', 'বুক, কাঁধ, হাতা, কলার, কোমর, ঝুল ও বিশেষ ফিটিং নির্দেশাবলী।')}</li>
              <li><strong>{t('Delivery & Pickup Information:', 'পিকআপ ও ডেলিভারি ঠিকানা:')}</strong> {t('House, street, area, thana, district, and delivery map pin for accurate doorstep service.', 'বাসার নম্বর, রোড, এলাকা, থানা, জেলা এবং সঠিক ডেলিভারির জন্য ম্যাপ লোকেশন।')}</li>
              <li><strong>{t('Payment Transaction Records:', 'পেমেন্ট ট্রানজ্যাকশন তথ্য:')}</strong> {t('Payment reference IDs and invoice numbers (we NEVER store card CVV or mobile wallet PINs).', 'পেমেন্ট ট্রানজ্যাকশন আইডি ও ইনভয়েস নম্বর (আমরা কখনো কার্ডের সিভিভি বা বিকাশ/নগদ পিন সংরক্ষণ করি না)।')}</li>
            </ul>
          </section>

          <section className="space-y-2 lg:space-y-3">
            <h2 className="text-base sm:text-lg lg:text-xl font-bold text-purple-950 font-serif-title flex items-center gap-2">
              <FileText className="w-4 h-4 lg:w-5 lg:h-5 text-orange-600" />
              {t('3. How We Use & Protect Your Data', '৩. তথ্যের ব্যবহার ও নিরাপত্তা')}
            </h2>
            <p>
              {t(
                'Your information is strictly used for crafting bespoke garments, coordinating authorized riders for fabric pickup and delivery, and sending order progress updates. Access is restricted to your own account and authorized shop staff handling your order, and we never sell customer data to third parties.',
                'আপনার তথ্য শুধুমাত্র নিখুঁত পোশাক সেলাই, অনুমোদিত রাইডারের মাধ্যমে কাপড় সংগ্রহ ও ডেলিভারি সমন্বয় এবং অর্ডার আপডেট জানানোর কাজে ব্যবহৃত হয়। কোনো তৃতীয় পক্ষের কাছে গ্রাহকের তথ্য বিক্রি বা শেয়ার করা হয় না।'
              )}
            </p>
          </section>

          <section className="space-y-2 lg:space-y-3">
            <h2 className="text-base sm:text-lg lg:text-xl font-bold text-purple-950 font-serif-title flex items-center gap-2">
              <Phone className="w-4 h-4 lg:w-5 lg:h-5 text-orange-600" />
              {t('4. Contact Data Privacy Desk', '৪. যোগাযোগ ও তথ্য সুরক্ষা ডেস্ক')}
            </h2>
            <p>
              {t(
                'If you have questions regarding data retention, account deletion, or wish to export your saved measurement profiles, please contact:',
                'ডাটা সংরক্ষণ, অ্যাকাউন্ট মুছে ফেলা বা আপনার সেভ করা মাপ সম্পর্কিত যেকোনো প্রয়োজনে যোগাযোগ করুন:'
              )}
            </p>
            <div className="bg-purple-50 p-4 lg:p-6 rounded-2xl border border-purple-200 text-xs lg:text-[15px] space-y-1 lg:space-y-1.5">
              <p className="font-bold text-purple-950">{f.shopName}</p>
              <p>
                {t('Email:', 'ইমেইল:')}{' '}
                <a href={f.contact.mailtoHref} className="text-orange-600 underline font-mono">
                  {f.email}
                </a>
              </p>
              <p className="font-mono tabular-nums">
                {t('Hotline:', 'হটলাইন:')}{' '}
                {f.contact.phoneTelHref ? (
                  <a href={f.contact.phoneTelHref} className="text-orange-600 underline">
                    {f.hotline}
                  </a>
                ) : (
                  f.hotline
                )}
              </p>
              <p>
                {t('Address:', 'ঠিকানা:')} {t(f.address, f.addressBn)}
              </p>
            </div>
          </section>
        </div>
        )}
      </div>
    </div>
  );
};
