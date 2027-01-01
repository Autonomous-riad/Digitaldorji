import React, { useState } from 'react';
import { useTailor } from '../../context/TailorContext';
import { useAuth } from '../../context/AuthContext';
import { useRouter } from '../../context/RouterContext';
import { contactApi, SecurityChallengePayload } from '../../services/api';
import { SecurityChallengeBox } from '../common/SecurityChallengeBox';
import { resolveShopContact } from '../../config/contactInfo';
import { toast } from 'sonner';
import {
  Phone,
  Mail,
  MapPin,
  Clock,
  MessageSquare,
  Send,
  CheckCircle2,
  ArrowLeft,
  Building2,
  AlertCircle,
  Loader2,
} from 'lucide-react';

export const ContactPage: React.FC = () => {
  const { t, lang, shopSettings } = useTailor();
  const { user } = useAuth();
  const { goBack, canGoBack } = useRouter();

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [ticketNumber, setTicketNumber] = useState<string | null>(null);
  const [challenge, setChallenge] = useState<SecurityChallengePayload | null>(null);
  const [captchaAnswer, setCaptchaAnswer] = useState('');
  const [honeypot, setHoneypot] = useState('');
  const [formData, setFormData] = useState({
    name: user?.name || '',
    phone: user?.phone || '',
    email: user?.email && !user.email.endsWith('@digitaldorji.client') ? user.email : '',
    subject: 'Bespoke Order Inquiry',
    message: '',
  });

  const contact = resolveShopContact(shopSettings, lang);
  const shopName = contact.shopName;
  const shopHotline = contact.phoneDisplay;
  const shopWhatsapp = contact.whatsappDisplay;
  const shopEmail = contact.email;
  const shopHours = t(contact.hoursEn, contact.hoursBn);
  const whatsappHref = contact.buildWhatsappLink(
    `Hello ${shopName}, I would like to inquire about your tailoring services.`
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    if (!challenge || !captchaAnswer.trim()) {
      const msg = t(
        'Please solve the security verification question before submitting.',
        'পাঠানোর আগে অনুগ্রহ করে নিরাপত্তা যাচাই প্রশ্নের উত্তর লিখুন।'
      );
      setErrorMsg(msg);
      toast.error(msg);
      return;
    }
    setSubmitting(true);
    try {
      const res = await contactApi.submitInquiry({
        name: formData.name.trim(),
        phone: formData.phone.trim(),
        email: formData.email.trim() || undefined,
        subject: formData.subject,
        message: formData.message.trim(),
        challengeToken: challenge.challengeToken,
        captchaAnswer: captchaAnswer.trim(),
        website: honeypot || undefined,
      });
      setTicketNumber(res.ticketNumber);
      setChallenge(null);
      setCaptchaAnswer('');
      toast.success(
        t('Inquiry submitted successfully!', 'আপনার বার্তা সফলভাবে পাঠানো হয়েছে!')
      );
      setFormData((prev) => ({ ...prev, message: '' }));
    } catch (err: any) {
      if (err?.data?.challenge) {
        setChallenge(err.data.challenge);
        setCaptchaAnswer('');
      } else {
        setChallenge(null);
        setCaptchaAnswer('');
      }
      const msg =
        err?.message ||
        t(
          'Could not submit your inquiry. Please check your phone number, message, and verification answer.',
          'আপনার বার্তা পাঠানো যায়নি। অনুগ্রহ করে মোবাইল নম্বর, বার্তা ও নিরাপত্তা যাচাই উত্তর যাচাই করুন।'
        );
      setErrorMsg(msg);
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="max-w-5xl mx-auto px-4 py-8 sm:py-12 text-[#1E2530]">
      <button
        type="button"
        onClick={() => goBack('/')}
        className="inline-flex items-center gap-2 text-xs lg:text-[14px] font-semibold text-[#434C5E] hover:text-[#1E2530] mb-6 cursor-pointer min-h-[36px]"
      >
        <ArrowLeft className="w-4 h-4" />
        <span>{canGoBack ? t('Back', 'ফিরে যান') : t('Back to Storefront', 'হোমপেজে ফিরে যান')}</span>
      </button>

      <div className="text-center max-w-2xl lg:max-w-3xl mx-auto mb-10">
        <h1 className="text-xl sm:text-2xl lg:text-3xl font-bold font-serif-title text-[#1E2530]">
          {t('Contact & Customer Support', 'যোগাযোগ ও কাস্টমার সাপোর্ট')}
        </h1>
        <p className="text-sm lg:text-base text-[#434C5E] mt-2 lg:mt-3 leading-relaxed">
          {t(
            'Have a question about fabric requirements, custom measurements, order updates, or bulk orders? Send us a message and our shop team will get back to you.',
            'কাপড়ের পরিমাণ, কাস্টম মাপ, অর্ডার আপডেট বা কর্পোরেট অর্ডার সংক্রান্ত যেকোনো তথ্যের জন্য আমাদের বার্তা পাঠান।'
          )}
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 sm:gap-8">
        {/* Live Shop Settings Contact Information Card */}
        <div className="lg:col-span-5 space-y-4">
          <div className="bg-[#FCFBF8] rounded-3xl border border-[#DCE0E6] p-6 lg:p-8 shadow-xs space-y-5 lg:space-y-6">
            <h2 className="text-base sm:text-lg lg:text-xl font-bold text-[#1E2530] font-serif-title flex items-center gap-2">
              <Building2 className="w-5 h-5 text-[#2C3A52]" />
              <span>{shopName}</span>
            </h2>

            <div className="space-y-4 lg:space-y-5 text-xs lg:text-[15px] text-[#434C5E]">
              <div className="flex items-start gap-3 lg:gap-3.5">
                <div className="w-9 h-9 lg:w-10 lg:h-10 rounded-xl bg-[#EFECE6] text-[#2C3A52] flex items-center justify-center shrink-0">
                  <MapPin className="w-4 h-4 lg:w-5 lg:h-5" />
                </div>
                <div className="space-y-1.5">
                  {contact.hasSeparateShowroom ? (
                    contact.addressEntries.map((entry) => (
                      <div key={entry.kind}>
                        <p className="font-bold text-[#1E2530]">
                          {t(`${entry.labelEn}:`, `${entry.labelBn}:`)}
                        </p>
                        <p className="mt-0.5 leading-relaxed lg:text-[14.5px]">{entry.value}</p>
                      </div>
                    ))
                  ) : (
                    <>
                      <p className="font-bold text-[#1E2530]">
                        {t('Workshop & Shop Address:', 'কারখানা ও শপের ঠিকানা:')}
                      </p>
                      <p className="mt-0.5 leading-relaxed lg:text-[14.5px]">
                        {contact.addressEntries[0]?.value}
                      </p>
                    </>
                  )}
                </div>
              </div>

              <div className="flex items-start gap-3 lg:gap-3.5">
                <div className="w-9 h-9 lg:w-10 lg:h-10 rounded-xl bg-[#EFECE6] text-[#2C3A52] flex items-center justify-center shrink-0">
                  <Phone className="w-4 h-4 lg:w-5 lg:h-5" />
                </div>
                <div>
                  <p className="font-bold text-[#1E2530]">{t('Phone Hotline:', 'হটলাইন নম্বর:')}</p>
                  {contact.phoneTelHref ? (
                    <a
                      href={contact.phoneTelHref}
                      className="text-sm lg:text-base font-bold text-[#2C3A52] font-mono tabular-nums hover:underline block mt-0.5"
                    >
                      {shopHotline}
                    </a>
                  ) : (
                    <p className="text-sm lg:text-base font-bold text-[#2C3A52] font-mono tabular-nums mt-0.5">
                      {shopHotline}
                    </p>
                  )}
                  {!contact.isSamePhoneAndWhatsapp && (
                    <p className="text-xs lg:text-[14px] text-[#434C5E] font-mono tabular-nums mt-0.5">
                      {t('WhatsApp:', 'হোয়াটসঅ্যাপ:')} {shopWhatsapp}
                    </p>
                  )}
                </div>
              </div>

              <div className="flex items-start gap-3 lg:gap-3.5">
                <div className="w-9 h-9 lg:w-10 lg:h-10 rounded-xl bg-[#EFECE6] text-[#2C3A52] flex items-center justify-center shrink-0">
                  <Mail className="w-4 h-4 lg:w-5 lg:h-5" />
                </div>
                <div>
                  <p className="font-bold text-[#1E2530]">{t('Email Support:', 'ইমেইল সাপোর্ট:')}</p>
                  <a
                    href={contact.mailtoHref}
                    className="hover:underline text-[#2C3A52] font-medium block mt-0.5 lg:text-[14.5px]"
                  >
                    {shopEmail}
                  </a>
                </div>
              </div>

              <div className="flex items-start gap-3 lg:gap-3.5">
                <div className="w-9 h-9 lg:w-10 lg:h-10 rounded-xl bg-[#EFECE6] text-[#2C3A52] flex items-center justify-center shrink-0">
                  <Clock className="w-4 h-4 lg:w-5 lg:h-5" />
                </div>
                <div>
                  <p className="font-bold text-[#1E2530]">{t('Working Hours:', 'কার্যসময়:')}</p>
                  {shopHours ? (
                    <p className="mt-0.5 leading-relaxed lg:text-[14.5px]">{shopHours}</p>
                  ) : (
                    <>
                      <p className="mt-0.5 lg:text-[14.5px]">
                        {t(
                          'Saturday – Thursday: 10:00 AM – 10:00 PM',
                          'শনিবার – বৃহস্পতিবার: সকাল ১০টা – রাত ১০টা'
                        )}
                      </p>
                      <p className="lg:text-[14.5px]">
                        {t(
                          'Friday: 3:00 PM – 9:00 PM',
                          'শুক্রবার: বিকাল ৩টা – রাত ৯টা'
                        )}
                      </p>
                    </>
                  )}
                </div>
              </div>
            </div>

            <a
              href={whatsappHref}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center justify-center gap-2 w-full min-h-[46px] py-3 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-sm lg:text-[15px] transition-colors shadow-xs"
            >
              <MessageSquare className="w-4 h-4" />
              <span>
                {t(`Chat on WhatsApp (${shopWhatsapp})`, `হোয়াটসঅ্যাপে চ্যাট করুন (${shopWhatsapp})`)}
              </span>
            </a>
          </div>
        </div>

        {/* Real Server-Backed Contact Form */}
        <div className="lg:col-span-7">
          <div className="bg-[#FCFBF8] rounded-3xl border border-[#DCE0E6] p-6 sm:p-8 lg:p-9 shadow-xs">
            <h2 className="text-base sm:text-lg lg:text-xl font-bold text-[#1E2530] font-serif-title mb-1 lg:mb-1.5">
              {t('Send a Message to Our Shop Team', 'আমাদের টিমকে বার্তা পাঠান')}
            </h2>
            <p className="text-xs lg:text-[14.5px] text-[#434C5E] mb-6">
              {t(
                'Your inquiry is logged directly with our shop team so we can call or WhatsApp you promptly.',
                'আপনার বার্তা সরাসরি আমাদের শপ টিমের কাছে পৌঁছাবে এবং দ্রুতই আপনার সাথে যোগাযোগ করা হবে।'
              )}
            </p>

            {ticketNumber ? (
              <div className="py-10 text-center space-y-4">
                <div className="w-16 h-16 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-700 mx-auto flex items-center justify-center">
                  <CheckCircle2 className="w-8 h-8" />
                </div>
                <div className="space-y-1">
                  <h3 className="text-lg font-bold text-[#1E2530] font-serif-title">
                    {t('Message Received!', 'আপনার বার্তা সফলভাবে গৃহীত হয়েছে!')}
                  </h3>
                  <p className="text-xs font-mono font-bold text-[#2C3A52] tabular-nums">
                    {t('Reference ID:', 'রেফারেন্স আইডি:')} {ticketNumber}
                  </p>
                </div>
                <p className="text-xs text-[#434C5E] max-w-md mx-auto leading-relaxed">
                  {t(
                    'Thank you for reaching out. Our shop team has received your inquiry and will contact you on your provided mobile number shortly.',
                    'যোগাযোগ করার জন্য ধন্যবাদ। আমাদের শপ টিম আপনার বার্তা পেয়েছে এবং শীঘ্রই আপনার মোবাইল নম্বরে যোগাযোগ করবে।'
                  )}
                </p>
                <div className="flex flex-wrap items-center justify-center gap-2.5 pt-2">
                  <a
                    href={contact.buildWhatsappLink(
                      `Hello ${shopName}, following up on my inquiry (${ticketNumber}).`
                    )}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="min-h-[44px] px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold inline-flex items-center gap-2 transition-colors"
                  >
                    <MessageSquare className="w-4 h-4" />
                    <span>{t('Follow Up on WhatsApp', 'হোয়াটসঅ্যাপে ফলো-আপ করুন')}</span>
                  </a>
                  <button
                    type="button"
                    onClick={() => setTicketNumber(null)}
                    className="min-h-[44px] px-5 py-2.5 rounded-xl border border-[#C5CBD4] bg-[#F6F4EF] hover:bg-[#EFECE6] text-[#1E2530] text-sm font-bold transition-colors cursor-pointer"
                  >
                    {t('Send Another Message', 'আরেকটি বার্তা পাঠান')}
                  </button>
                </div>
              </div>
            ) : (
              <form onSubmit={handleSubmit} className="space-y-4">
                {errorMsg && (
                  <div
                    role="alert"
                    className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-medium flex items-start gap-2"
                  >
                    <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                    <span>{errorMsg}</span>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 lg:gap-5">
                  <div>
                    <label className="block text-xs lg:text-[14px] font-semibold text-[#1E2530] mb-1 lg:mb-1.5">
                      {t('Your Name *', 'আপনার নাম *')}
                    </label>
                    <input
                      type="text"
                      required
                      minLength={2}
                      placeholder={t('e.g. Tanvir Ahmed', 'যেমন: তানভীর আহমেদ')}
                      value={formData.name}
                      onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                      className="w-full min-h-[44px] px-4 py-2.5 rounded-xl border border-[#C5CBD4] bg-white text-sm lg:text-[15px] text-[#1E2530] focus:outline-none focus:ring-2 focus:ring-[#2C3A52]/25 focus:border-[#2C3A52]"
                    />
                  </div>

                  <div>
                    <label className="block text-xs lg:text-[14px] font-semibold text-[#1E2530] mb-1 lg:mb-1.5">
                      {t('Phone Number (01XXXXXXXXX) *', 'মোবাইল নম্বর *')}
                    </label>
                    <input
                      type="tel"
                      required
                      placeholder="01712345678"
                      value={formData.phone}
                      onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                      className="w-full min-h-[44px] px-4 py-2.5 rounded-xl border border-[#C5CBD4] bg-white text-sm lg:text-[15px] font-mono tabular-nums text-[#1E2530] focus:outline-none focus:ring-2 focus:ring-[#2C3A52]/25 focus:border-[#2C3A52]"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 lg:gap-5">
                  <div>
                    <label className="block text-xs lg:text-[14px] font-semibold text-[#1E2530] mb-1 lg:mb-1.5">
                      {t('Email Address (Optional)', 'ইমেইল এড্রেস (ঐচ্ছিক)')}
                    </label>
                    <input
                      type="email"
                      placeholder="name@example.com"
                      value={formData.email}
                      onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                      className="w-full min-h-[44px] px-4 py-2.5 rounded-xl border border-[#C5CBD4] bg-white text-sm lg:text-[15px] text-[#1E2530] focus:outline-none focus:ring-2 focus:ring-[#2C3A52]/25 focus:border-[#2C3A52]"
                    />
                  </div>

                  <div>
                    <label className="block text-xs lg:text-[14px] font-semibold text-[#1E2530] mb-1 lg:mb-1.5">
                      {t('Topic / Garment Type', 'বিষয় বা পোশাকের ধরন')}
                    </label>
                    <select
                      value={formData.subject}
                      onChange={(e) => setFormData({ ...formData, subject: e.target.value })}
                      className="w-full min-h-[44px] px-4 py-2.5 rounded-xl border border-[#C5CBD4] bg-white text-sm lg:text-[15px] text-[#1E2530] focus:outline-none focus:ring-2 focus:ring-[#2C3A52]/25 focus:border-[#2C3A52]"
                    >
                      <option value="Bespoke Order Inquiry">
                        {t('Bespoke Tailoring Inquiry', 'কাস্টম সেলাই সংক্রান্ত তথ্য')}
                      </option>
                      <option value="Fabric Measurement Question">
                        {t('Fabric Yardage Advice', 'কাপড়ের পরিমাণ পরামর্শ')}
                      </option>
                      <option value="Order Support">
                        {t('Order Status / Cancellation Help', 'অর্ডার স্ট্যাটাস বা বাতিল সহায়তা')}
                      </option>
                      <option value="Alteration Request">
                        {t('Alteration / Fitting Support', 'অলটারেশন বা ফিটিং সেবা')}
                      </option>
                      <option value="Corporate / Bulk Order">
                        {t('Corporate / Bulk Orders', 'কর্পোরেট বা বাল্ক অর্ডার')}
                      </option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-xs lg:text-[14px] font-semibold text-[#1E2530] mb-1 lg:mb-1.5">
                    {t('Your Message / Requirement Details *', 'আপনার বার্তা বা বিস্তারিত তথ্য *')}
                  </label>
                  <textarea
                    required
                    minLength={10}
                    rows={4}
                    placeholder={t(
                      'Tell us about your order number, garment design, fabric material, or delivery question...',
                      'আপনার অর্ডার নম্বর, পোশাকের ডিজাইন বা যেকোনো প্রশ্ন বিস্তারিত লিখুন...'
                    )}
                    value={formData.message}
                    onChange={(e) => setFormData({ ...formData, message: e.target.value })}
                    className="w-full px-4 py-3 rounded-xl border border-[#C5CBD4] bg-white text-sm lg:text-[15px] text-[#1E2530] focus:outline-none focus:ring-2 focus:ring-[#2C3A52]/25 focus:border-[#2C3A52] resize-none"
                  />
                </div>

                <SecurityChallengeBox
                  scope="contact"
                  language={lang}
                  challenge={challenge}
                  onChallengeChange={setChallenge}
                  answer={captchaAnswer}
                  onAnswerChange={setCaptchaAnswer}
                  honeypot={honeypot}
                  onHoneypotChange={setHoneypot}
                  autoLoad
                />

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full min-h-[46px] py-3 rounded-xl bg-[#2C3A52] hover:bg-[#1E2530] disabled:opacity-60 text-[#FCFBF8] font-bold text-sm lg:text-[15.5px] flex items-center justify-center gap-2 transition-colors cursor-pointer shadow-xs"
                >
                  {submitting ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>{t('Sending Message...', 'বার্তা পাঠানো হচ্ছে...')}</span>
                    </>
                  ) : (
                    <>
                      <Send className="w-4 h-4" />
                      <span>{t('Submit Inquiry', 'বার্তা পাঠান')}</span>
                    </>
                  )}
                </button>
              </form>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
