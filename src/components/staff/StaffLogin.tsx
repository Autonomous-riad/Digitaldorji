import React, { useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { useTailor } from '../../context/TailorContext';
import { useRouter } from '../../context/RouterContext';
import { authApi } from '../../services/api';
import {
  Mail,
  Lock,
  AlertCircle,
  CheckCircle2,
  ArrowLeft,
  Scissors,
  Eye,
  EyeOff,
} from 'lucide-react';

const isSafeLogoUrl = (url?: string) => {
  const s = String(url || '').trim();
  if (!s) return false;
  return s.startsWith('/uploads/') || s.startsWith('https://') || s.startsWith('http://');
};

export const StaffLogin: React.FC = () => {
  const { staffLogin, isLoading } = useAuth();
  const { lang, setLang, t, shopSettings } = useTailor();
  const { navigate } = useRouter();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [logoFailed, setLogoFailed] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Forgot password inline panel state
  const [forgotMode, setForgotMode] = useState(false);
  const [forgotEmail, setForgotEmail] = useState('');
  const [forgotSubmitting, setForgotSubmitting] = useState(false);
  const [forgotNotice, setForgotNotice] = useState('');
  const [forgotError, setForgotError] = useState('');

  const brandName = (shopSettings?.shopName || '').trim() || 'Digital Dorji';
  const brandLogoUrl = !logoFailed && isSafeLogoUrl(shopSettings?.brandLogoUrl) ? shopSettings?.brandLogoUrl : '';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage('');
    setIsSubmitting(true);

    try {
      await staffLogin(email, password);
      navigate('/staff/dashboard');
    } catch (err: any) {
      setErrorMessage(
        err.message ||
          t(
            'Could not log in. Please check your staff email and password.',
            'লগইন ব্যর্থ হয়েছে: সঠিক স্টাফ ইমেইল ও পাসওয়ার্ড দিন।'
          )
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleForgotSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setForgotError('');
    setForgotNotice('');
    setForgotSubmitting(true);
    try {
      const res = await authApi.staffForgotPassword(forgotEmail.trim());
      setForgotNotice(
        lang === 'bn'
          ? res.messageBn ||
              'এই ইমেইলে কোনো সক্রিয় স্টাফ অ্যাকাউন্ট থাকলে পাসওয়ার্ড রিসেটের অনুরোধ শপ অ্যাডমিনের কাছে পাঠানো হয়েছে।'
          : res.message ||
              'If an active staff account is registered with that email, a password reset request has been sent to the Shop Administrator.'
      );
    } catch (err: any) {
      setForgotError(
        err.message ||
          t('Please enter a valid work email address.', 'সঠিক স্টাফ ইমেইল ঠিকানা দিন।')
      );
    } finally {
      setForgotSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F4F1EA] text-[#0F172A] flex flex-col justify-center py-10 px-4 sm:px-6 lg:px-8 font-sans">
      <div className="sm:mx-auto sm:w-full sm:max-w-md">
        {/* Top Row: Back to Storefront + Language Toggle */}
        <div className="mb-6 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => navigate('/')}
            className="min-h-[40px] inline-flex items-center gap-1.5 text-xs font-semibold text-[#475569] hover:text-[#0F172A] transition-colors cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>{t('Back to Storefront', 'দোকানে ফিরে যান')}</span>
          </button>

          <div className="flex items-center bg-[#EFECE6] rounded-xl p-0.5 border border-[#DCE0E6] text-xs">
            <button
              type="button"
              onClick={() => setLang('en')}
              className={`min-h-[34px] px-2.5 rounded-lg font-semibold cursor-pointer transition-colors ${
                lang === 'en' ? 'bg-[#FCFBF8] text-[#0F172A] shadow-2xs' : 'text-[#475569] hover:text-[#0F172A]'
              }`}
            >
              EN
            </button>
            <button
              type="button"
              onClick={() => setLang('bn')}
              className={`min-h-[34px] px-2.5 rounded-lg font-semibold font-bengali cursor-pointer transition-colors ${
                lang === 'bn' ? 'bg-[#FCFBF8] text-[#0F172A] shadow-2xs' : 'text-[#475569] hover:text-[#0F172A]'
              }`}
            >
              বাংলা
            </button>
          </div>
        </div>

        <div className="flex justify-center">
          {brandLogoUrl ? (
            <div className="w-14 h-14 rounded-2xl bg-[#FCFBF8] border border-[#DCE0E6] p-1.5 flex items-center justify-center overflow-hidden">
              <img
                src={brandLogoUrl}
                alt={brandName}
                referrerPolicy="no-referrer"
                onError={() => setLogoFailed(true)}
                className="w-full h-full object-contain"
              />
            </div>
          ) : (
            <div className="w-12 h-12 rounded-2xl bg-[#1E293B] flex items-center justify-center text-[#FCFBF8]">
              <Scissors className="w-6 h-6" />
            </div>
          )}
        </div>

        <h1 className="mt-4 text-center text-2xl sm:text-3xl font-bold tracking-tight font-serif-title text-[#0F172A] [text-wrap:balance]">
          {t(`${brandName} Staff`, `${brandName} স্টাফ পোর্টাল`)}
        </h1>
        <p className="mt-1.5 text-center text-xs sm:text-sm text-[#475569]">
          {forgotMode
            ? t(
                'Request a temporary password reset from the Shop Administrator.',
                'শপ অ্যাডমিনের কাছে পাসওয়ার্ড রিসেটের অনুরোধ পাঠান।'
              )
            : t(
                'Log in for workshop tailors, managers, and delivery riders.',
                'ওয়ার্কশপ কারিগর, ম্যানেজার ও ডেলিভারি রাইডারদের লগইন।'
              )}
        </p>
      </div>

      <div className="mt-6 sm:mx-auto sm:w-full sm:max-w-md">
        <div className="bg-[#FCFBF8] py-7 px-5 sm:px-8 rounded-2xl border border-[#DCE0E6]">
          {forgotMode ? (
            <div className="space-y-4">
              {forgotError && (
                <div className="p-3.5 bg-rose-50 border border-rose-200 rounded-xl flex items-start gap-2.5 text-xs text-rose-800 font-medium">
                  <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                  <span>{forgotError}</span>
                </div>
              )}

              {forgotNotice && (
                <div className="p-3.5 bg-emerald-50 border border-emerald-200 rounded-xl flex items-start gap-2.5 text-xs text-emerald-900 font-medium">
                  <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                  <span>{forgotNotice}</span>
                </div>
              )}

              <form className="space-y-4" onSubmit={handleForgotSubmit}>
                <div>
                  <label className="block text-xs font-semibold text-[#0F172A] mb-1.5">
                    {t('Staff Work Email', 'স্টাফ ইমেইল ঠিকানা')}
                  </label>
                  <div className="relative">
                    <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-[#64748B]">
                      <Mail className="w-4 h-4" />
                    </div>
                    <input
                      type="email"
                      required
                      value={forgotEmail}
                      onChange={(e) => setForgotEmail(e.target.value)}
                      placeholder="staff@digitaldorji.com"
                      className="w-full min-h-[44px] pl-9 pr-3 py-2.5 bg-[#F6F4EF] border border-[#C5CBD4] rounded-xl text-sm text-[#0F172A] placeholder:text-[#64748B] focus:outline-none focus:bg-[#FCFBF8] focus:border-[#1E293B] transition-colors"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={forgotSubmitting}
                  className="w-full min-h-[46px] py-2.5 px-4 bg-[#1E293B] hover:bg-[#0F172A] disabled:opacity-60 text-[#FCFBF8] text-sm font-semibold rounded-xl transition-colors cursor-pointer"
                >
                  {forgotSubmitting
                    ? t('Sending request...', 'অনুরোধ পাঠানো হচ্ছে...')
                    : t('Request Password Reset', 'পাসওয়ার্ড রিসেট অনুরোধ পাঠান')}
                </button>
              </form>

              <button
                type="button"
                onClick={() => {
                  setForgotMode(false);
                  setForgotError('');
                  setForgotNotice('');
                }}
                className="w-full min-h-[40px] text-xs font-semibold text-[#475569] hover:text-[#0F172A] transition-colors cursor-pointer"
              >
                {t('Back to Staff Sign In', 'লগইন ফর্মে ফিরে যান')}
              </button>
            </div>
          ) : (
            <>
              {errorMessage && (
                <div className="mb-5 p-3.5 bg-rose-50 border border-rose-200 rounded-xl flex items-start gap-2.5 text-xs text-rose-800 font-medium">
                  <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                  <span>{errorMessage}</span>
                </div>
              )}

              <form className="space-y-4" onSubmit={handleSubmit}>
                <div>
                  <label className="block text-xs font-semibold text-[#0F172A] mb-1.5">
                    {t('Staff Email', 'স্টাফ ইমেইল')}
                  </label>
                  <div className="relative">
                    <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-[#64748B]">
                      <Mail className="w-4 h-4" />
                    </div>
                    <input
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="staff@digitaldorji.com"
                      className="w-full min-h-[44px] pl-9 pr-3 py-2.5 bg-[#F6F4EF] border border-[#C5CBD4] rounded-xl text-sm text-[#0F172A] placeholder:text-[#64748B] focus:outline-none focus:bg-[#FCFBF8] focus:border-[#1E293B] transition-colors"
                    />
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="block text-xs font-semibold text-[#0F172A]">
                      {t('Password', 'পাসওয়ার্ড')}
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        setForgotEmail(email);
                        setForgotError('');
                        setForgotNotice('');
                        setForgotMode(true);
                      }}
                      className="text-xs font-semibold text-[#334155] hover:text-[#0F172A] underline underline-offset-2 cursor-pointer"
                    >
                      {t('Forgot password?', 'পাসওয়ার্ড ভুলে গেছেন?')}
                    </button>
                  </div>
                  <div className="relative">
                    <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-[#64748B]">
                      <Lock className="w-4 h-4" />
                    </div>
                    <input
                      type={showPassword ? 'text' : 'password'}
                      required
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••••"
                      className="w-full min-h-[44px] pl-9 pr-11 py-2.5 bg-[#F6F4EF] border border-[#C5CBD4] rounded-xl text-sm text-[#0F172A] placeholder:text-[#64748B] focus:outline-none focus:bg-[#FCFBF8] focus:border-[#1E293B] transition-colors"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      className="absolute inset-y-0 right-1 flex items-center justify-center w-9 text-[#64748B] hover:text-[#0F172A] cursor-pointer"
                      aria-label={showPassword ? t('Hide password', 'পাসওয়ার্ড লুকান') : t('Show password', 'পাসওয়ার্ড দেখুন')}
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={isSubmitting || isLoading}
                  className="w-full min-h-[46px] py-2.5 px-4 bg-[#1E293B] hover:bg-[#0F172A] disabled:opacity-60 text-[#FCFBF8] text-sm font-semibold rounded-xl transition-colors cursor-pointer"
                >
                  {isSubmitting
                    ? t('Logging in...', 'লগইন হচ্ছে...')
                    : t('Log in', 'প্রবেশ করুন')}
                </button>
              </form>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
