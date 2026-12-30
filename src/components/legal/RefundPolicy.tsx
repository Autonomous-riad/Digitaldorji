import React from 'react';
import { useTailor } from '../../context/TailorContext';
import { useRouter } from '../../context/RouterContext';
import { RefreshCw, CheckCircle2, ShieldAlert, HeartHandshake, ArrowLeft, MessageCircle } from 'lucide-react';
import { CustomPolicyBody, usePolicyOverride } from './CustomPolicyContent';
import { extractLivePolicyFacts, toBanglaNumber } from '../../utils/defaultPolicyContent';

import { buildUnifiedStorePolicies } from '../../config/storePolicies';

export const RefundPolicy: React.FC = () => {
  const { t, lang, shopSettings } = useTailor();
  const { goBack, canGoBack, navigate } = useRouter();
  const { hasCustomBody, customTitle, paragraphs } = usePolicyOverride('refund');
  const f = extractLivePolicyFacts(shopSettings);
  const altDaysBn = toBanglaNumber(f.alterationDays);
  const policy = buildUnifiedStorePolicies(lang, f.deliveryConfig, {
    radiusKm: f.radiusKm,
    alterationDays: f.alterationDays,
  });

  const rawContact = f.contact.whatsappDisplay;
  const waHref = f.contact.buildWhatsappLink(
    t(
      `Hello ${f.shopName}, I have a question about a ${f.alterationDays}-day free alteration or size exchange for my order.`,
      `হ্যালো ${f.shopName}, আমার অর্ডারের ${altDaysBn} দিনের ফ্রি অলটারেশন বা সাইজ এক্সচেঞ্জ সম্পর্কে জানতে চাই।`
    )
  );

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
            <RefreshCw className="w-6 h-6 lg:w-7 lg:h-7" />
          </div>
          <div>
            <h1 className="text-xl sm:text-2xl lg:text-3xl font-bold font-serif-title text-purple-950">
              {customTitle || t('Alteration, Exchange & Refund Policy', 'অলটারেশন, এক্সচেঞ্জ ও রিফান্ড নীতিমালা')}
            </h1>
            <p className="text-xs lg:text-[15px] text-purple-950/65 mt-1">
              {t(
                `${f.alterationDays}-Day Free Custom Alteration, Ready-Made Size Exchange & Cancellation Rules`,
                `${altDaysBn} দিনের ফ্রি কাস্টম অলটারেশন, রেডিমেড সাইজ এক্সচেঞ্জ ও রিফান্ড নীতিমালা`
              )}
            </p>
          </div>
        </div>

        {hasCustomBody ? (
          <CustomPolicyBody paragraphs={paragraphs} />
        ) : (
        <div className="prose prose-purple max-w-none text-sm lg:text-base text-purple-950/85 space-y-6 lg:space-y-8 leading-relaxed">
          <section className="space-y-2 lg:space-y-3">
            <h2 className="text-base sm:text-lg lg:text-xl font-bold text-purple-950 font-serif-title flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 lg:w-5 lg:h-5 text-emerald-600" />
              {t(`1. Custom Tailoring — ${f.alterationDays}-Day Free Doorstep Alteration`, `১. কাস্টম টেইলারিং — ${altDaysBn} দিনের ফ্রি ডোরস্টেপ অলটারেশন`)}
            </h2>
            <p>{policy.customAlterationFull}</p>
          </section>

          <section className="space-y-2 lg:space-y-3">
            <h2 className="text-base sm:text-lg lg:text-xl font-bold text-purple-950 font-serif-title flex items-center gap-2">
              <RefreshCw className="w-4 h-4 lg:w-5 lg:h-5 text-orange-600" />
              {t(`2. Ready-Made & Accessories — ${f.alterationDays}-Day Size Exchange`, `২. রেডিমেড ও অ্যাক্সেসরিজ — ${altDaysBn} দিনের সাইজ এক্সচেঞ্জ`)}
            </h2>
            <p>{policy.readyMadeExchangeFull}</p>
          </section>

          <section className="space-y-2 lg:space-y-3">
            <h2 className="text-base sm:text-lg lg:text-xl font-bold text-purple-950 font-serif-title flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 lg:w-5 lg:h-5 text-orange-600" />
              {t('3. Order Cancellation & Prepaid Refunds', '৩. অর্ডার বাতিল ও অগ্রিম পেমেন্ট রিফান্ড')}
            </h2>
            <ul className="list-disc pl-5 space-y-1.5 lg:space-y-2">
              <li>{policy.cancellationFull}</li>
              <li>{policy.prepaidRefundFull}</li>
            </ul>
          </section>

          <section className="space-y-3 lg:space-y-4">
            <h2 className="text-base sm:text-lg lg:text-xl font-bold text-purple-950 font-serif-title flex items-center gap-2">
              <HeartHandshake className="w-4 h-4 lg:w-5 lg:h-5 text-orange-600" />
              {t('4. How to Request an Alteration or Exchange', '৪. যেভাবে অলটারেশন বা এক্সচেঞ্জ আবেদন করবেন')}
            </h2>
            <p>
              {t(
                `Open your Account (/account) or Order Tracking (/track-orders) page within ${f.alterationDays} days of delivery and click "Request Alteration" on your custom tailoring order. For ready-made size exchanges or refund inquiries, message our WhatsApp Helpline at ${rawContact} with your order number.`,
                `ডেলিভারির ${altDaysBn} দিনের মধ্যে আপনার অ্যাকাউন্ট (/account) অথবা অর্ডার ট্র্যাকিং (/track-orders) পেইজে গিয়ে কাস্টম টেইলারিং অর্ডারের পাশে "Request Alteration" বাটনে ক্লিক করুন। রেডিমেড সাইজ এক্সচেঞ্জ বা রিফান্ডের জন্য আপনার অর্ডার নম্বরসহ আমাদের হোয়াটসঅ্যাপে (${rawContact}) মেসেজ দিন।`
              )}
            </p>
            <div className="flex flex-wrap items-center gap-2.5 lg:gap-3 pt-1 not-prose">
              <button
                type="button"
                onClick={() => navigate('/track-orders')}
                className="inline-flex items-center gap-2 min-h-[42px] px-4 lg:px-5 py-2 lg:py-2.5 bg-[#1E293B] hover:bg-[#0F172A] text-white text-xs lg:text-[14.5px] font-semibold rounded-xl cursor-pointer transition-colors"
              >
                <RefreshCw className="w-3.5 h-3.5 lg:w-4 lg:h-4" />
                <span>{t('Track Order & Request Alteration', 'অর্ডার ট্র্যাক ও অলটারেশন আবেদন')}</span>
              </button>
              <a
                href={waHref}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 min-h-[42px] px-4 lg:px-5 py-2 lg:py-2.5 bg-[#ECFDF5] hover:bg-[#D1FAE5] text-[#065F46] border border-[#A7F3D0] text-xs lg:text-[14.5px] font-semibold rounded-xl transition-colors"
              >
                <MessageCircle className="w-3.5 h-3.5 lg:w-4 lg:h-4" />
                <span>{t(`WhatsApp (${rawContact})`, `হোয়াটসঅ্যাপ (${rawContact})`)}</span>
              </a>
            </div>
          </section>
        </div>
        )}
      </div>
    </div>
  );
};
