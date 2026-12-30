import React, { useState, useMemo } from 'react';
import {
  HelpCircle,
  ChevronDown,
  Truck,
  Scissors,
  CreditCard,
  RotateCcw,
  Ruler,
  Phone,
  MessageCircle,
  PackageSearch,
} from 'lucide-react';
import { useTailor } from '../context/TailorContext';
import { useRouter } from '../context/RouterContext';
import { resolveEffectiveDeliveryConfig, buildDeliveryPolicyText } from '../config/deliveryFees';
import { buildUnifiedStorePolicies } from '../config/storePolicies';
import { resolveShopContact } from '../config/contactInfo';

interface FaqEntry {
  id: string;
  category: 'ordering' | 'delivery' | 'measurements' | 'payment' | 'returns';
  questionEn: string;
  questionBn: string;
  answerEn: string;
  answerBn: string;
}

export const FaqPage: React.FC = () => {
  const { t, lang, shopSettings } = useTailor();
  const { navigate } = useRouter();
  const [activeCategory, setActiveCategory] = useState<'all' | FaqEntry['category']>('all');
  const [openId, setOpenId] = useState<string | null>('order-guest');

  const deliveryConfig = useMemo(
    () => resolveEffectiveDeliveryConfig(shopSettings),
    [shopSettings]
  );
  const deliveryTextEn = useMemo(
    () => buildDeliveryPolicyText('en', deliveryConfig),
    [deliveryConfig]
  );
  const deliveryTextBn = useMemo(
    () => buildDeliveryPolicyText('bn', deliveryConfig),
    [deliveryConfig]
  );
  const policiesEn = useMemo(
    () => buildUnifiedStorePolicies('en', deliveryConfig),
    [deliveryConfig]
  );
  const policiesBn = useMemo(
    () => buildUnifiedStorePolicies('bn', deliveryConfig),
    [deliveryConfig]
  );
  const contact = useMemo(
    () => resolveShopContact(shopSettings, lang === 'bn' ? 'bn' : 'en'),
    [shopSettings, lang]
  );

  const faqs: FaqEntry[] = useMemo(
    () => [
      {
        id: 'order-guest',
        category: 'ordering',
        questionEn: 'Do I need to create an account to place an order?',
        questionBn: 'অর্ডার করার জন্য কি অ্যাকাউন্ট খুলতে হবে?',
        answerEn:
          'No. You can place custom tailoring, ready-made, and accessory orders as a guest using your name, Bangladeshi mobile number, and delivery address. You can track your order anytime using your order number and phone number.',
        answerBn:
          'না। অ্যাকাউন্ট ছাড়াই গেস্ট হিসেবে আপনার নাম, বাংলাদেশি মোবাইল নম্বর এবং ঠিকানা দিয়ে কাস্টম টেইলারিং, রেডিমেড ও অ্যাক্সেসরিজ অর্ডার করতে পারবেন। অর্ডার নম্বর ও ফোন নম্বর দিয়ে যেকোনো সময় অর্ডার ট্র্যাক করা যাবে।',
      },
      {
        id: 'order-mixed',
        category: 'ordering',
        questionEn: 'Can I order ready-made clothes and custom tailoring together?',
        questionBn: 'আমি কি রেডিমেড পোশাক এবং কাস্টম টেইলারিং একসাথে অর্ডার করতে পারব?',
        answerEn: `${policiesEn.splitDeliveryFull} Ready-made items typically dispatch in 1–2 business days in Chattogram or 2–4 business days in Dhaka, while custom tailoring follows its crafting timeline.`,
        answerBn: `${policiesBn.splitDeliveryFull} রেডিমেড পণ্য সাধারণত চট্টগ্রামে ১–২ কর্মদিবস এবং ঢাকায় ২–৪ কর্মদিবসে ডেলিভারি হয়, আর কাস্টম টেইলারিং নির্ধারিত সেলাই সময় অনুযায়ী তৈরি হয়।`,
      },
      {
        id: 'delivery-fees',
        category: 'delivery',
        questionEn: 'What are the delivery charges across Bangladesh?',
        questionBn: 'সারাদেশে ডেলিভারি চার্জ কত?',
        answerEn: `${deliveryTextEn.chattogramTitle} · ${deliveryTextEn.dhakaTitle} · ${deliveryTextEn.outsideTitle}. ${deliveryTextEn.freeDeliveryLabel}.`,
        answerBn: `${deliveryTextBn.chattogramTitle} · ${deliveryTextBn.dhakaTitle} · ${deliveryTextBn.outsideTitle}। ${deliveryTextBn.freeDeliveryLabel}।`,
      },
      {
        id: 'delivery-3km',
        category: 'delivery',
        questionEn: 'Is own-fabric pickup and delivery really free inside the 3 km local zone?',
        questionBn: '৩ কিমি লোকাল জোনের মধ্যে নিজের কাপড়ের পিকআপ ও ডেলিভারি কি সত্যিই ফ্রি?',
        answerEn: policiesEn.ownFabricLocalZoneFull,
        answerBn: policiesBn.ownFabricLocalZoneFull,
      },
      {
        id: 'delivery-split',
        category: 'delivery',
        questionEn: 'How does split delivery work if my cart has both ready-made and tailored items?',
        questionBn: 'কার্টে রেডিমেড ও টেইলারিং দুই ধরনের পণ্য থাকলে স্প্লিট ডেলিভারি কীভাবে কাজ করে?',
        answerEn: policiesEn.splitDeliveryFull,
        answerBn: policiesBn.splitDeliveryFull,
      },
      {
        id: 'measure-options',
        category: 'measurements',
        questionEn: 'How do I provide my measurements for custom tailoring?',
        questionBn: 'কাস্টম টেইলারিংয়ের জন্য মাপ কীভাবে দেব?',
        answerEn:
          'You can choose from three convenient options: (1) enter tape measurements using our guided visual steps, (2) pick a standard S–XXL size template and customize fit notes, or (3) schedule a doorstep sample-garment pickup if you are inside our Chattogram local workshop zone.',
        answerBn:
          'আপনি তিনটি সহজ পদ্ধতির যেকোনোটি বেছে নিতে পারেন: (১) আমাদের গাইড দেখে নিজে মাপ দিন, (২) স্ট্যান্ডার্ড S–XXL সাইজ বেছে নিয়ে প্রয়োজনীয় নোট দিন, অথবা (৩) আমাদের চট্টগ্রাম লোকাল ওয়ার্কশপ জোনের মধ্যে থাকলে মাপের জন্য একটি পুরনো পোশাক হোম পিকআপ শিডিউল করুন।',
      },
      {
        id: 'measure-size-chart',
        category: 'measurements',
        questionEn: 'How do I pick the right ready-made size?',
        questionBn: 'রেডিমেড পোশাকের সঠিক সাইজ কীভাবে বুঝব?',
        answerEn:
          'Every ready-made apparel page includes an interactive Size Chart button right above the size selector with chest, length, and shoulder measurements in inches. If you are between sizes, we recommend choosing the slightly roomier size.',
        answerBn:
          'প্রতিটি রেডিমেড পোশাকের পেজে সাইজ নির্বাচনের ওপরেই "সাইজ চার্ট" বাটন রয়েছে, যেখানে ইঞ্চিতে বুক, লম্বা ও কাঁধের মাপ দেওয়া আছে। দুই সাইজের মাঝামাঝি হলে একটু আরামদায়ক বড় সাইজটি বেছে নেওয়ার পরামর্শ দেওয়া হয়।',
      },
      {
        id: 'payment-methods',
        category: 'payment',
        questionEn: 'What payment methods are accepted?',
        questionBn: 'কোন কোন পেমেন্ট মাধ্যম গ্রহণ করা হয়?',
        answerEn:
          'Cash on Delivery (COD) is available for ready-made items, accessories, and own-fabric tailoring. Shop-fabric custom tailoring orders require an advance payment (via online SSLCommerz gateway — bKash, Nagad, cards — or manual bKash/Nagad transfer when enabled), with the remaining balance payable upon delivery.',
        answerBn:
          'রেডিমেড পণ্য, অ্যাক্সেসরিজ এবং নিজের কাপড়ের টেইলারিংয়ের জন্য ক্যাশ অন ডেলিভারি (COD) সুবিধা আছে। শপের কাপড়ে কাস্টম টেইলারিং অর্ডারের ক্ষেত্রে অগ্রিম পেমেন্ট (অনলাইন SSLCommerz — বিকাশ, নগদ, কার্ড — অথবা ম্যানুয়াল বিকাশ/নগদ চালু থাকলে তার মাধ্যমে) দিতে হয় এবং বাকি টাকা ডেলিভারির সময় পরিশোধ করা যায়।',
      },
      {
        id: 'payment-failed',
        category: 'payment',
        questionEn: 'What happens if my online payment fails or gets interrupted?',
        questionBn: 'অনলাইন পেমেন্ট ব্যর্থ বা বিচ্ছিন্ন হলে কী হবে?',
        answerEn:
          'Your order stays safely reserved in "Payment Pending" status for 45 minutes so you can retry payment without creating duplicate orders. If you do not complete payment within 45 minutes, the pending order expires automatically and reserved stock is released.',
        answerBn:
          'আপনার অর্ডারটি ৪৫ মিনিট পর্যন্ত "পেমেন্ট পেন্ডিং" অবস্থায় সংরক্ষিত থাকে, যাতে ডুপ্লিকেট অর্ডার ছাড়াই আবার পেমেন্ট চেষ্টা করতে পারেন। ৪৫ মিনিটের মধ্যে পেমেন্ট সম্পন্ন না হলে পেন্ডিং অর্ডারটি স্বয়ংক্রিয়ভাবে বাতিল হয়ে স্টক ফিরে আসে।',
      },
      {
        id: 'returns-alteration',
        category: 'returns',
        questionEn: 'What is the difference between custom tailoring alteration and ready-made exchange?',
        questionBn: 'কাস্টম টেইলারিং অলটারেশন এবং রেডিমেড সাইজ এক্সচেঞ্জের মধ্যে পার্থক্য কী?',
        answerEn: `${policiesEn.customAlterationFull} ${policiesEn.readyMadeExchangeFull}`,
        answerBn: `${policiesBn.customAlterationFull} ${policiesBn.readyMadeExchangeFull}`,
      },
      {
        id: 'returns-cancel-refund',
        category: 'returns',
        questionEn: 'How do cancellations and prepaid refunds work?',
        questionBn: 'অর্ডার বাতিল ও অগ্রিম টাকার রিফান্ড কীভাবে কাজ করে?',
        answerEn: `${policiesEn.cancellationFull} ${policiesEn.prepaidRefundFull}`,
        answerBn: `${policiesBn.cancellationFull} ${policiesBn.prepaidRefundFull}`,
      },
      {
        id: 'returns-request-alteration',
        category: 'returns',
        questionEn: 'How do I request a free alteration after my tailored outfit is delivered?',
        questionBn: 'টেইলারিং পোশাক ডেলিভারি পাওয়ার পর ফ্রি অলটারেশন কীভাবে চাইব?',
        answerEn:
          'Open the Track Order page, enter your order number and phone number, and click "Request Alteration" once your custom tailoring order is marked Delivered. Your order code will be prefilled automatically.',
        answerBn:
          'অর্ডার ট্র্যাক পেজে গিয়ে আপনার অর্ডার নম্বর ও ফোন নম্বর দিন। কাস্টম টেইলারিং অর্ডার ডেলিভার্ড হলে সেখানেই "অলটারেশন অনুরোধ করুন" বাটন দেখতে পাবেন—আপনার অর্ডার কোড স্বয়ংক্রিয়ভাবে পূরণ হয়ে থাকবে।',
      },
    ],
    [deliveryTextEn, deliveryTextBn, policiesEn, policiesBn]
  );

  const categories: Array<{
    id: 'all' | FaqEntry['category'];
    labelEn: string;
    labelBn: string;
    icon: React.ReactNode;
  }> = [
    { id: 'all', labelEn: 'All Questions', labelBn: 'সব প্রশ্ন', icon: <HelpCircle className="w-3.5 h-3.5" /> },
    { id: 'ordering', labelEn: 'Ordering', labelBn: 'অর্ডারিং', icon: <Scissors className="w-3.5 h-3.5" /> },
    { id: 'delivery', labelEn: 'Delivery & Pickup', labelBn: 'ডেলিভারি ও পিকআপ', icon: <Truck className="w-3.5 h-3.5" /> },
    { id: 'measurements', labelEn: 'Sizing & Fit', labelBn: 'মাপ ও সাইজ', icon: <Ruler className="w-3.5 h-3.5" /> },
    { id: 'payment', labelEn: 'Payments', labelBn: 'পেমেন্ট', icon: <CreditCard className="w-3.5 h-3.5" /> },
    { id: 'returns', labelEn: 'Returns & Alterations', labelBn: 'এক্সচেঞ্জ ও অলটারেশন', icon: <RotateCcw className="w-3.5 h-3.5" /> },
  ];

  const visibleFaqs =
    activeCategory === 'all' ? faqs : faqs.filter((item) => item.category === activeCategory);

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-12 space-y-8">
      {/* Header */}
      <div className="text-center space-y-2.5 max-w-2xl mx-auto">
        <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-purple-900/75">
          <HelpCircle className="w-3.5 h-3.5" />
          <span>{t('Help Center', 'সহায়তা কেন্দ্র')}</span>
        </span>
        <h1 className="text-2xl sm:text-3xl lg:text-4xl font-extrabold text-purple-950 font-serif-title">
          {t('Frequently Asked Questions', 'সাধারণ জিজ্ঞাসা (FAQ)')}
        </h1>
        <p className="text-sm sm:text-base text-[#434C5E] leading-relaxed">
          {t(
            'Clear answers about custom tailoring, ready-made sizing, Chattogram local 3 km free pickup & delivery, payments, and returns.',
            'কাস্টম টেইলারিং, রেডিমেড সাইজ, চট্টগ্রামে ৩ কিমি ফ্রি পিকআপ ও ডেলিভারি, পেমেন্ট এবং এক্সচেঞ্জ নীতিমালা সম্পর্কে স্পষ্ট উত্তর।'
          )}
        </p>
      </div>

      {/* Category Filters */}
      <div className="flex flex-wrap items-center justify-center gap-2">
        {categories.map((cat) => {
          const active = activeCategory === cat.id;
          return (
            <button
              key={cat.id}
              type="button"
              onClick={() => setActiveCategory(cat.id)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs sm:text-sm font-bold border transition-colors cursor-pointer ${
                active
                  ? 'bg-purple-950 text-cream-50 border-purple-950 shadow-xs'
                  : 'bg-cream-50 text-purple-950/80 border-cream-300 hover:border-purple-950/40 hover:bg-cream-100'
              }`}
            >
              {cat.icon}
              <span>{t(cat.labelEn, cat.labelBn)}</span>
            </button>
          );
        })}
      </div>

      {/* Accordion List */}
      <div className="space-y-3">
        {visibleFaqs.map((item) => {
          const isOpen = openId === item.id;
          return (
            <div
              key={item.id}
              className={`rounded-2xl border transition-colors overflow-hidden ${
                isOpen
                  ? 'bg-cream-50 border-purple-950/35 shadow-xs'
                  : 'bg-cream-50/75 border-cream-300 hover:border-purple-950/25'
              }`}
            >
              <button
                type="button"
                onClick={() => setOpenId(isOpen ? null : item.id)}
                aria-expanded={isOpen}
                className="w-full px-5 py-4 flex items-center justify-between gap-4 text-left cursor-pointer"
              >
                <span className="text-sm sm:text-base font-bold text-purple-950 leading-snug">
                  {t(item.questionEn, item.questionBn)}
                </span>
                <ChevronDown
                  className={`w-4 h-4 text-purple-900 shrink-0 transition-transform duration-200 ${
                    isOpen ? 'rotate-180' : ''
                  }`}
                />
              </button>
              {isOpen && (
                <div className="px-5 pb-4 pt-0 text-sm text-[#364050] leading-relaxed border-t border-cream-200/80">
                  <p className="pt-3">{t(item.answerEn, item.answerBn)}</p>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Quick Action / Still Need Help */}
      <div className="bg-cream-100 rounded-2xl border border-cream-300 p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <h2 className="text-base sm:text-lg font-bold text-purple-950 font-serif-title">
            {t('Still have a question?', 'আরও কোনো প্রশ্ন আছে?')}
          </h2>
          <p className="text-xs sm:text-sm text-[#434C5E]">
            {t(
              'Track an existing order or speak directly with our Chattogram workshop support team.',
              'চলমান অর্ডার ট্র্যাক করুন অথবা আমাদের চট্টগ্রাম ওয়ার্কশপ সাপোর্ট টিমের সাথে সরাসরি কথা বলুন।'
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => navigate('/track-orders')}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-cream-50 hover:bg-cream-200 border border-cream-300 text-purple-950 text-xs sm:text-sm font-bold transition-colors cursor-pointer"
          >
            <PackageSearch className="w-4 h-4" />
            <span>{t('Track Order', 'অর্ডার ট্র্যাক')}</span>
          </button>

          {contact.phoneTelHref && (
            <a
              href={contact.phoneTelHref}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-purple-950 hover:bg-purple-900 text-cream-50 text-xs sm:text-sm font-bold transition-colors"
            >
              <Phone className="w-4 h-4" />
              <span>{t('Call Support', 'কল করুন')}</span>
            </a>
          )}

          {contact.whatsappHref && (
            <a
              href={contact.whatsappHref}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs sm:text-sm font-bold transition-colors"
            >
              <MessageCircle className="w-4 h-4" />
              <span>{t('WhatsApp', 'হোয়াটসঅ্যাপ')}</span>
            </a>
          )}
        </div>
      </div>
    </div>
  );
};
