import React from 'react';
import { useTailor } from '../../context/TailorContext';
import { useRouter } from '../../context/RouterContext';
import { Truck, MapPin, Clock, PackageCheck, ShieldCheck, ArrowLeft } from 'lucide-react';
import { CustomPolicyBody, usePolicyOverride } from './CustomPolicyContent';

export const ShippingPolicy: React.FC = () => {
  const { t } = useTailor();
  const { goBack, canGoBack } = useRouter();
  const { hasCustomBody, customTitle, paragraphs } = usePolicyOverride('shipping');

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
            <Truck className="w-6 h-6 lg:w-7 lg:h-7" />
          </div>
          <div>
            <h1 className="text-xl sm:text-2xl lg:text-3xl font-bold font-serif-title text-purple-950">
              {customTitle || t('Shipping & Doorstep Logistics Policy', 'শিপিং ও ডোরস্টেপ ডেলিভারি নীতিমালা')}
            </h1>
            <p className="text-xs lg:text-[15px] text-purple-950/65 mt-1">
              {t('Two-Way Logistics: Doorstep Fabric Pickup + Handcrafted Garment Delivery', 'টু-ওয়ে লজিস্টিকস: বাসা থেকে কাপড় সংগ্রহ ও তৈরি পোশাক ডেলিভারি')}
            </p>
          </div>
        </div>

        {hasCustomBody ? (
          <CustomPolicyBody paragraphs={paragraphs} />
        ) : (
        <div className="prose prose-purple max-w-none text-sm lg:text-base text-purple-950/85 space-y-6 lg:space-y-8 leading-relaxed">
          <section className="space-y-2 lg:space-y-3">
            <h2 className="text-base sm:text-lg lg:text-xl font-bold text-purple-950 font-serif-title flex items-center gap-2">
              <MapPin className="w-4 h-4 lg:w-5 lg:h-5 text-orange-600" />
              {t('1. Geographic Coverage Zones', '১. সার্ভিস কভারেজ এরিয়া')}
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 lg:gap-5 my-3 lg:my-4">
              <div className="bg-purple-50 p-3.5 lg:p-5 rounded-2xl border border-purple-200">
                <h3 className="font-bold text-sm lg:text-base text-purple-950">Dhaka Metro</h3>
                <p className="text-xs lg:text-[14.5px] lg:leading-relaxed text-purple-950/75 mt-1 lg:mt-1.5">Dhanmondi, Gulshan, Banani, Uttara, Mirpur, Mohammadpur, Bashundhara, Lalmatia, Motijheel, Old Dhaka.</p>
              </div>
              <div className="bg-purple-50 p-3.5 lg:p-5 rounded-2xl border border-purple-200">
                <h3 className="font-bold text-sm lg:text-base text-purple-950">Chattogram Metro</h3>
                <p className="text-xs lg:text-[14.5px] lg:leading-relaxed text-purple-950/75 mt-1 lg:mt-1.5">GEC Circle, Nasirabad, Agrabad, Khulshi, Panchlaish, Halishahar.</p>
              </div>
              <div className="bg-purple-50 p-3.5 lg:p-5 rounded-2xl border border-purple-200">
                <h3 className="font-bold text-sm lg:text-base text-purple-950">Sylhet Metro</h3>
                <p className="text-xs lg:text-[14.5px] lg:leading-relaxed text-purple-950/75 mt-1 lg:mt-1.5">Zindabazar, Amberkhana, Upashahar, Shibganj, Kumarpara.</p>
              </div>
            </div>
          </section>

          <section className="space-y-2 lg:space-y-3">
            <h2 className="text-base sm:text-lg lg:text-xl font-bold text-purple-950 font-serif-title flex items-center gap-2">
              <Clock className="w-4 h-4 lg:w-5 lg:h-5 text-orange-600" />
              {t('2. Pickup & Delivery Timelines', '২. সময়সূচী ও ডেলিভারি স্পিড')}
            </h2>
            <ul className="list-disc pl-5 space-y-1 lg:space-y-2">
              <li><strong>{t('Standard Doorstep Service:', 'স্ট্যান্ডার্ড সেবা:')}</strong> {t('Fabric pickup next day • Finished delivery in 4 days (৳80 delivery charge).', 'পরের দিন কাপড় সংগ্রহ • ৪ দিনে সেলাইকৃত পোশাক ডেলিভারি (ডেলিভারি চার্জ ৳৮০)।')}</li>
              <li><strong>{t('Express Fast-Track:', 'এক্সপ্রেস ফাস্ট-ট্র্যাক:')}</strong> {t('Same-day pickup • Finished delivery in 48 hours (+৳250 express surcharge).', 'একই দিনে কাপড় সংগ্রহ • ৪৮ ঘণ্টায় ডেলিভারি (+৳২৫০ এক্সপ্রেস ফি)।')}</li>
              <li><strong>{t('Free Delivery Tier:', 'ফ্রি ডেলিভারি:')}</strong> {t('Free two-way doorstep pickup & delivery on tailoring orders above ৳1,500.', '৳১,৫০০ টাকার অধিক অর্ডারে ডোরস্টেপ পিকআপ ও ডেলিভারি সম্পূর্ণ ফ্রি।')}</li>
            </ul>
          </section>

          <section className="space-y-2 lg:space-y-3">
            <h2 className="text-base sm:text-lg lg:text-xl font-bold text-purple-950 font-serif-title flex items-center gap-2">
              <PackageCheck className="w-4 h-4 lg:w-5 lg:h-5 text-orange-600" />
              {t('3. Tamper-Proof Packaging & OTP Verification', '৩. বারকোড ব্যাগ ও ওটিপি ভেরিফিকেশন')}
            </h2>
            <p>
              {t(
                'During pickup, your unstitched fabric is sealed in an individually barcoded waterproof security pouch in your presence. Upon delivery, the rider requests a 4-digit SMS OTP to confirm handover to the correct recipient.',
                'কাপড় কালেকশনের সময় আপনার সামনেই বারকোডযুক্ত ওয়াটারপ্রুফ সিকিউরিটি ব্যাগে কাপড় সিল করা হয়। ডেলিভারির সময় ৪ ডিজিটের এসএমএস ওটিপি নিশ্চিত করে পোশাক হস্তান্তর সম্পন্ন করা হয়।'
              )}
            </p>
          </section>
        </div>
        )}
      </div>
    </div>
  );
};
