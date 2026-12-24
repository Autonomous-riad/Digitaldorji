import React from 'react';
import { useTailor } from '../../context/TailorContext';
import { useRouter } from '../../context/RouterContext';
import { RefreshCw, CheckCircle2, ShieldAlert, HeartHandshake, ArrowLeft, MessageCircle } from 'lucide-react';

export const RefundPolicy: React.FC = () => {
  const { t, shopSettings } = useTailor();
  const { goBack, canGoBack, navigate } = useRouter();

  const rawContact = (shopSettings?.whatsappNumber || shopSettings?.hotline || '+8801700824567').trim();
  const digitsOnly = rawContact.replace(/[^\d]/g, '');
  const waPhone = digitsOnly.startsWith('0')
    ? `88${digitsOnly}`
    : digitsOnly.startsWith('880')
    ? digitsOnly
    : digitsOnly.length === 10
    ? `880${digitsOnly}`
    : '8801700824567';
  const waHref = `https://wa.me/${waPhone}?text=${encodeURIComponent(
    t(
      'Hello Digital Dorji, I have a question about a 7-day free alteration for my custom tailoring order.',
      'হ্যালো ডিজিটাল দর্জি, আমার কাস্টম টেইলারিং অর্ডারের ৭ দিনের ফ্রি অলটারেশন সম্পর্কে জানতে চাই।'
    )
  )}`;

  return (
    <div className="max-w-4xl mx-auto px-4 py-8 sm:py-12">
      <button
        onClick={() => goBack('/')}
        className="inline-flex items-center gap-2 text-xs font-semibold text-purple-900/70 hover:text-purple-950 mb-6 cursor-pointer"
      >
        <ArrowLeft className="w-4 h-4" />
        <span>{canGoBack ? t('Back', 'ফিরে যান') : t('Back to Storefront', 'হোমপেজে ফিরে যান')}</span>
      </button>

      <div className="bg-white rounded-3xl border border-purple-100 shadow-sm p-6 sm:p-10">
        <div className="flex items-center gap-3 mb-6">
          <div className="w-12 h-12 rounded-2xl bg-purple-950 text-orange-400 flex items-center justify-center shrink-0 shadow-sm">
            <RefreshCw className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-xl sm:text-2xl font-bold font-serif-title text-purple-950">
              {t('Alteration & Fit Guarantee Policy', 'অলটারেশন ও ফিটিং নীতিমালা')}
            </h1>
            <p className="text-xs text-purple-950/60 mt-1">
              {t('100% Fit Guarantee & Bangladesh Consumer Rights Protection Act 2009 Compliant', '১০০% ফিটিং নিশ্চয়তা ও ভোক্তা অধিকার সংরক্ষণ আইন ২০০৯ অনুসারে প্রযোজ্য')}
            </p>
          </div>
        </div>

        <div className="prose prose-purple max-w-none text-sm text-purple-950/80 space-y-6 leading-relaxed">
          <section className="space-y-2">
            <h2 className="text-base sm:text-lg font-bold text-purple-950 font-serif-title flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-600" />
              {t('1. 7-Day Free Doorstep Alteration Guarantee', '১. ৭ দিনের ফ্রি ডোরস্টেপ অলটারেশন')}
            </h2>
            <p>
              {t(
                'We take extreme pride in master craftsmanship. For delivered custom tailoring orders (both customer-provided fabric and shop fabric), if your garment requires fitting adjustments such as tightening, loosening, hem adjustment, or sleeve alignment, we provide 100% free doorstep pickup and re-alteration within 7 days of delivery.',
                'আমাদের কারিগরদের কাটিংয়ে আমরা সম্পূর্ণ আস্থাশীল। ডেলিভারিকৃত কাস্টম টেইলারিং অর্ডারের (গ্রাহকের নিজস্ব কাপড় ও শপ ফ্যাব্রিক উভয়ই) ক্ষেত্রে মাপ বা ফিটিং সমন্বয়ের প্রয়োজন হলে ডেলিভারির ৭ দিনের মধ্যে আমাদের রাইডার সম্পূর্ণ বিনামূল্যে বাসা থেকে পোশাক সংগ্রহ করে রি-অলটারেশন করে পৌঁছে দেবে।'
              )}
            </p>
            <p className="text-xs text-purple-950/65">
              {t(
                'Note: The 7-day free alteration request applies to custom tailoring orders only. Ready-made garments and accessories are excluded.',
                'দ্রষ্টব্য: ৭ দিনের ফ্রি অলটারেশন সুবিধা শুধুমাত্র কাস্টম টেইলারিং অর্ডারের জন্য প্রযোজ্য। রেডিমেড পোশাক ও অ্যাক্সেসরিজ এর আওতাভুক্ত নয়।'
              )}
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="text-base sm:text-lg font-bold text-purple-950 font-serif-title flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 text-orange-600" />
              {t('2. Fabric Replacement & Reimbursement', '২. ফ্যাব্রিক ক্ষতিপূরণ ও রিফান্ড গ্যারান্টি')}
            </h2>
            <p>
              {t(
                'In the extremely rare event of cloth damage during our atelier cutting process or a deviation from confirmed measurement specifications exceeding 1.0 inch, Digital Dorji will:',
                'আমাদের কারখানায় কাটিংয়ে অনাকাঙ্ক্ষিত কোনো ক্রটি বা নির্ধারিত মাপের সাথে ১ ইঞ্চির বেশি অসঙ্গতি দেখা দিলে ডিজিটাল দর্জি গ্রাহককে নিম্নোক্ত সুবিধা দেবে:'
              )}
            </p>
            <ul className="list-disc pl-5 space-y-1">
              <li>{t('Refund 100% of the tailoring stitching charges via bKash / Nagad within 48 hours.', '৪৮ ঘণ্টার মধ্যে বিকাশ/নগদের মাধ্যমে ১০০% সেলাই চার্জ রিফান্ড।')}</li>
              <li>{t('Compensate the verified retail market value of the customer’s unstitched fabric.', 'গ্রাহকের কাপড়ের বাজারমূল্যের পূর্ণ ক্ষতিপূরণ প্রদান।')}</li>
            </ul>
          </section>

          <section className="space-y-3">
            <h2 className="text-base sm:text-lg font-bold text-purple-950 font-serif-title flex items-center gap-2">
              <HeartHandshake className="w-4 h-4 text-orange-600" />
              {t('3. How to Request an Alteration', '৩. যেভাবে অলটারেশনের আবেদন করবেন')}
            </h2>
            <p>
              {t(
                `Open your Account (/account) or Order Tracking (/track-orders) page within 7 days of delivery and click "Request Alteration" on your custom tailoring order to select fit issues, add tailor notes, and upload optional photos. You can also message our WhatsApp Helpline at ${rawContact} with your order number. Our team will dispatch a pickup rider within 24 hours.`,
                `ডেলিভারির ৭ দিনের মধ্যে আপনার অ্যাকাউন্ট (/account) অথবা অর্ডার ট্র্যাকিং (/track-orders) পেইজে গিয়ে কাস্টম টেইলারিং অর্ডারের পাশে "Request Alteration" বাটনে ক্লিক করুন। সেখানে ফিটিং সমস্যা নির্বাচন, নোট এবং ঐচ্ছিক ছবি যুক্ত করতে পারবেন। চাইলে আপনার অর্ডার নম্বরসহ আমাদের হোয়াটসঅ্যাপ নম্বরে (${rawContact}) মেসেজ দিতে পারেন। ২৪ ঘণ্টার মধ্যে রাইডার পাঠানো হবে।`
              )}
            </p>
            <div className="flex flex-wrap items-center gap-2.5 pt-1 not-prose">
              <button
                type="button"
                onClick={() => navigate('/track-orders')}
                className="inline-flex items-center gap-2 min-h-[42px] px-4 py-2 bg-[#1E293B] hover:bg-[#0F172A] text-white text-xs font-semibold rounded-xl cursor-pointer transition-colors"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>{t('Track Order & Request Alteration', 'অর্ডার ট্র্যাক ও অলটারেশন আবেদন')}</span>
              </button>
              <a
                href={waHref}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 min-h-[42px] px-4 py-2 bg-[#ECFDF5] hover:bg-[#D1FAE5] text-[#065F46] border border-[#A7F3D0] text-xs font-semibold rounded-xl transition-colors"
              >
                <MessageCircle className="w-3.5 h-3.5" />
                <span>{t(`WhatsApp (${rawContact})`, `হোয়াটসঅ্যাপ (${rawContact})`)}</span>
              </a>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
};
