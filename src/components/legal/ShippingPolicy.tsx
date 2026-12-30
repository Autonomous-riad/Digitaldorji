import React from 'react';
import { useTailor } from '../../context/TailorContext';
import { useRouter } from '../../context/RouterContext';
import { Truck, MapPin, Clock, PackageCheck, ShieldCheck, ArrowLeft } from 'lucide-react';
import { CustomPolicyBody, usePolicyOverride } from './CustomPolicyContent';
import { extractLivePolicyFacts, toBanglaNumber } from '../../utils/defaultPolicyContent';
import {
  buildDeliveryPolicyText,
  resolveEffectiveDeliveryConfig,
} from '../../config/deliveryFees';
import { buildUnifiedStorePolicies } from '../../config/storePolicies';

export const ShippingPolicy: React.FC = () => {
  const { t, lang, shopSettings } = useTailor();
  const { goBack, canGoBack } = useRouter();
  const { hasCustomBody, customTitle, paragraphs } = usePolicyOverride('shipping');
  const f = extractLivePolicyFacts(shopSettings);
  const deliveryConfig = resolveEffectiveDeliveryConfig(shopSettings);
  const deliveryPolicy = buildDeliveryPolicyText(lang, deliveryConfig, {
    radiusKm: f.radiusKm,
    zoneListEn: f.zoneListEn,
    zoneListBn: f.zoneListBn,
  });
  const unifiedPolicy = buildUnifiedStorePolicies(lang, deliveryConfig, {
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
            <Truck className="w-6 h-6 lg:w-7 lg:h-7" />
          </div>
          <div>
            <h1 className="text-xl sm:text-2xl lg:text-3xl font-bold font-serif-title text-purple-950">
              {customTitle || t('Shipping & Doorstep Logistics Policy', 'ডেলিভারি ও কাপড় সংগ্রহ নীতিমালা')}
            </h1>
            <p className="text-xs lg:text-[15px] text-purple-950/65 mt-1">
              {t('Local Doorstep Pickup + Nationwide Courier Delivery', 'লোকাল ডোরস্টেপ কাপড় সংগ্রহ ও সারাদেশে হোম ডেলিভারি')}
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
              {t('1. Service Zones & Live Delivery Charges', '১. সার্ভিস এলাকা ও ডেলিভারি চার্জ')}
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 lg:gap-5 my-3 lg:my-4">
              <div className="bg-purple-50 p-3.5 lg:p-5 rounded-2xl border border-purple-200">
                <h3 className="font-bold text-sm lg:text-base text-purple-950 font-mono tabular-nums">
                  {deliveryPolicy.chattogramTitle}
                </h3>
                <p className="text-xs lg:text-[14.5px] lg:leading-relaxed text-purple-950/75 mt-1 lg:mt-1.5">
                  {deliveryPolicy.chattogramDesc}
                </p>
              </div>
              <div className="bg-purple-50 p-3.5 lg:p-5 rounded-2xl border border-purple-200">
                <h3 className="font-bold text-sm lg:text-base text-purple-950 font-mono tabular-nums">
                  {deliveryPolicy.dhakaTitle}
                </h3>
                <p className="text-xs lg:text-[14.5px] lg:leading-relaxed text-purple-950/75 mt-1 lg:mt-1.5">
                  {deliveryPolicy.dhakaDesc}
                </p>
              </div>
              <div className="bg-purple-50 p-3.5 lg:p-5 rounded-2xl border border-purple-200">
                <h3 className="font-bold text-sm lg:text-base text-purple-950 font-mono tabular-nums">
                  {deliveryPolicy.outsideTitle}
                </h3>
                <p className="text-xs lg:text-[14.5px] lg:leading-relaxed text-purple-950/75 mt-1 lg:mt-1.5">
                  {deliveryPolicy.outsideDesc}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 lg:gap-5">
              <div className="bg-emerald-50/70 p-3.5 lg:p-5 rounded-2xl border border-emerald-200">
                <h3 className="font-bold text-sm lg:text-base text-emerald-950 flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0" />
                  <span>{deliveryPolicy.freeDeliveryLabel}</span>
                </h3>
                <p className="text-xs lg:text-[14.5px] lg:leading-relaxed text-emerald-950/80 mt-1 lg:mt-1.5">
                  {deliveryPolicy.freeDeliveryDesc}
                </p>
              </div>
              <div className="bg-cream-50 p-3.5 lg:p-5 rounded-2xl border border-purple-200">
                <h3 className="font-bold text-sm lg:text-base text-purple-950 font-mono tabular-nums">
                  {deliveryPolicy.tailoringPickupLabel}
                </h3>
                <p className="text-xs lg:text-[14.5px] lg:leading-relaxed text-purple-950/75 mt-1 lg:mt-1.5">
                  {deliveryPolicy.tailoringPickupDesc}{' '}
                  <span className="text-purple-950/65">({t(f.zoneListEn, f.zoneListBn)})</span>
                </p>
              </div>
            </div>
          </section>

          <section className="space-y-2 lg:space-y-3">
            <h2 className="text-base sm:text-lg lg:text-xl font-bold text-purple-950 font-serif-title flex items-center gap-2">
              <Clock className="w-4 h-4 lg:w-5 lg:h-5 text-orange-600" />
              {t('2. Pickup & Delivery Timelines', '২. সময়সূচী ও ডেলিভারি সময়')}
            </h2>
            <ul className="list-disc pl-5 space-y-1 lg:space-y-2">
              <li>
                <strong>{t('Custom Tailoring:', 'কাস্টম টেইলারিং:')}</strong>{' '}
                {t(
                  `Standard stitching and finishing takes ${f.standardDays} days from fabric receipt at our workshop (${f.contact.workshopAddressEn}).`,
                  `আমাদের ওয়ার্কশপে (${f.contact.workshopAddressBn}) কাপড় পৌঁছানোর পর সাধারণত ${toBanglaNumber(f.standardDays)} দিনে তৈরি পোশাক ডেলিভারি প্রস্তুত হয়।`
                )}
              </li>
              <li>
                <strong>{t('Own-Fabric 3km Local Zone:', 'নিজস্ব কাপড় (লোকাল ৩ কি.মি. জোন):')}</strong>{' '}
                {unifiedPolicy.ownFabricLocalZoneFull}
              </li>
              <li>
                <strong>{t('Mixed & Split Delivery:', 'মিক্সড ও স্প্লিট ডেলিভারি:')}</strong>{' '}
                {unifiedPolicy.splitDeliveryFull}
              </li>
              <li>
                <strong>{t('Ready-Made Orders:', 'রেডিমেড অর্ডার:')}</strong>{' '}
                {deliveryPolicy.readyMadeTimelineSentence}
              </li>
            </ul>
          </section>

          <section className="space-y-2 lg:space-y-3">
            <h2 className="text-base sm:text-lg lg:text-xl font-bold text-purple-950 font-serif-title flex items-center gap-2">
              <PackageCheck className="w-4 h-4 lg:w-5 lg:h-5 text-orange-600" />
              {t('3. Safe Packaging & Order Tracking', '৩. নিরাপদ প্যাকেজিং ও লাইভ ট্র্যাকিং')}
            </h2>
            <p>
              {t(
                'Every fabric pickup and finished garment is tagged with your order number and tracked step by step. For delivery support, message us on ',
                'কাপড় সংগ্রহ থেকে ডেলিভারি পর্যন্ত প্রতিটি অর্ডার নম্বর দিয়ে ট্যাগ করা থাকে এবং ধাপে ধাপে আপডেট পাওয়া যায়। যেকোনো ডেলিভারি সহায়তায় '
              )}
              {f.contact.whatsappHref ? (
                <a
                  href={f.contact.whatsappHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-mono font-semibold text-emerald-700 underline tabular-nums"
                >
                  {t(`WhatsApp (${f.whatsapp})`, `হোয়াটসঅ্যাপ (${f.whatsapp})`)}
                </a>
              ) : (
                <span>{t(`WhatsApp (${f.whatsapp})`, `হোয়াটসঅ্যাপ (${f.whatsapp})`)}</span>
              )}
              {t(' or call ', ' অথবা হটলাইনে ')}
              {f.contact.phoneTelHref ? (
                <a
                  href={f.contact.phoneTelHref}
                  className="font-mono font-semibold text-purple-950 underline tabular-nums"
                >
                  {f.hotline}
                </a>
              ) : (
                <span className="font-mono tabular-nums">{f.hotline}</span>
              )}
              {t('.', ' যোগাযোগ করুন।')}
            </p>
          </section>
        </div>
        )}
      </div>
    </div>
  );
};
