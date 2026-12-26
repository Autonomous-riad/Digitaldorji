import React, { useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { useTailor } from '../../context/TailorContext';
import { useRouter } from '../../context/RouterContext';
import { Scissors, Mail, Lock, KeyRound, AlertCircle, ArrowLeft, Eye, EyeOff } from 'lucide-react';

export const AdminLogin: React.FC = () => {
  const { adminLogin, isLoading } = useAuth();
  const { lang, setLang, t } = useTailor();
  const { navigate } = useRouter();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage('');
    setIsSubmitting(true);

    try {
      await adminLogin(email, password);
      navigate('/admin/dashboard');
    } catch (err: any) {
      setErrorMessage(
        err.message ||
          t(
            'Authentication failed: Invalid owner credentials or insufficient privileges.',
            'লগইন ব্যর্থ হয়েছে: ইমেইল বা পাসওয়ার্ড সঠিক নয় অথবা অ্যাডমিন অনুমতি নেই।'
          )
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F4F1EA] text-[#0F172A] flex flex-col justify-center py-8 px-4 sm:px-6 lg:px-8 font-sans">
      <div className="sm:mx-auto sm:w-full sm:max-w-md">
        <div className="mb-6 flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => navigate('/')}
            className="inline-flex items-center gap-1.5 min-h-[44px] px-2 -ml-2 text-xs font-semibold text-[#334155] hover:text-[#0F172A] transition-colors cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>{t('Back to Storefront', 'দোকানে ফিরে যান')}</span>
          </button>

          <div className="flex items-center bg-[#EFECE6] rounded-xl p-1 border border-[#DCE0E6] text-xs">
            <button
              type="button"
              onClick={() => setLang('en')}
              className={`px-2.5 py-1.5 rounded-lg font-semibold cursor-pointer transition-colors ${
                lang === 'en' ? 'bg-[#FCFBF8] text-[#0F172A] shadow-2xs' : 'text-[#475569] hover:text-[#0F172A]'
              }`}
            >
              EN
            </button>
            <button
              type="button"
              onClick={() => setLang('bn')}
              className={`px-2.5 py-1.5 rounded-lg font-semibold font-bengali cursor-pointer transition-colors ${
                lang === 'bn' ? 'bg-[#FCFBF8] text-[#0F172A] shadow-2xs' : 'text-[#475569] hover:text-[#0F172A]'
              }`}
            >
              বাংলা
            </button>
          </div>
        </div>

        <div className="flex justify-center">
          <button
            type="button"
            onClick={() => navigate('/staff')}
            aria-label={t('Open Staff Portal', 'স্টাফ পোর্টালে যান')}
            title={t('Staff Portal', 'স্টাফ পোর্টাল')}
            className="w-14 h-14 rounded-2xl bg-[#1E293B] hover:bg-[#0F172A] active:scale-95 border border-[#0F172A] flex items-center justify-center text-[#FCFBF8] shadow-sm cursor-pointer transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1E293B] focus-visible:ring-offset-2 focus-visible:ring-offset-[#F4F1EA]"
          >
            <Scissors className="w-7 h-7" />
          </button>
        </div>

        <h1 className="mt-4 text-center text-2xl sm:text-3xl font-bold tracking-tight font-serif-title text-[#0F172A]">
          {t('Digital Dorji Owner Portal', 'ডিজিটাল দর্জি মালিক পোর্টাল')}
        </h1>
        <p className="mt-1.5 text-center text-xs sm:text-sm text-[#475569]">
          {t('Log in to manage orders, workshop & deliveries', 'অর্ডার, সেলাই ওয়ার্কশপ ও ডেলিভারি পরিচালনায় প্রবেশ করুন')}
        </p>
      </div>

      <div className="mt-7 sm:mx-auto sm:w-full sm:max-w-md">
        <div className="bg-[#FCFBF8] py-7 px-5 sm:px-8 rounded-2xl border border-[#DCE0E6] shadow-xs">
          {errorMessage && (
            <div className="mb-5 p-3.5 bg-rose-50 border border-rose-200 rounded-xl flex items-start gap-2.5 text-xs text-rose-800 font-medium">
              <AlertCircle className="w-4 h-4 text-rose-700 shrink-0 mt-0.5" />
              <span>{errorMessage}</span>
            </div>
          )}

          <form className="space-y-4" onSubmit={handleSubmit}>
            <div>
              <label htmlFor="admin-email" className="block text-xs font-semibold text-[#0F172A] mb-1.5">
                {t('Owner / Admin Email', 'মালিক / অ্যাডমিন ইমেইল')}
              </label>
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-[#475569]">
                  <Mail className="w-4 h-4" />
                </div>
                <input
                  id="admin-email"
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="owner@digitaldorji.com"
                  className="w-full min-h-[46px] pl-10 pr-3.5 py-2.5 bg-[#F6F4EF] border border-[#C5CBD4] rounded-xl text-sm text-[#0F172A] placeholder:text-[#64748B] focus:outline-none focus:bg-[#FCFBF8] focus:border-[#1E293B] focus:ring-2 focus:ring-[#1E293B]/15 transition-all"
                />
              </div>
            </div>

            <div>
              <label htmlFor="admin-password" className="block text-xs font-semibold text-[#0F172A] mb-1.5">
                {t('Password', 'পাসওয়ার্ড')}
              </label>
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-[#475569]">
                  <Lock className="w-4 h-4" />
                </div>
                <input
                  id="admin-password"
                  type={showPassword ? 'text' : 'password'}
                  required
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full min-h-[46px] pl-10 pr-12 py-2.5 bg-[#F6F4EF] border border-[#C5CBD4] rounded-xl text-sm text-[#0F172A] placeholder:text-[#64748B] focus:outline-none focus:bg-[#FCFBF8] focus:border-[#1E293B] focus:ring-2 focus:ring-[#1E293B]/15 transition-all"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  className="absolute inset-y-0 right-0 px-3.5 flex items-center text-[#475569] hover:text-[#0F172A] cursor-pointer"
                  aria-label={showPassword ? t('Hide password', 'পাসওয়ার্ড লুকান') : t('Show password', 'পাসওয়ার্ড দেখুন')}
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={isSubmitting || isLoading}
              className="w-full min-h-[48px] mt-2 flex items-center justify-center gap-2 py-3 px-4 bg-[#1E293B] hover:bg-[#0F172A] text-[#FCFBF8] font-semibold text-sm rounded-xl shadow-xs transition-colors cursor-pointer disabled:opacity-50"
            >
              <KeyRound className="w-4 h-4" />
              <span>
                {isSubmitting
                  ? t('Logging in...', 'যাচাই করা হচ্ছে...')
                  : t('Log in to Owner Portal', 'মালিক পোর্টালে প্রবেশ করুন')}
              </span>
            </button>
          </form>

          <div className="mt-6 pt-4 border-t border-[#DCE0E6]">
            <p className="text-xs text-[#475569] leading-relaxed text-center">
              {t(
                'This portal is restricted to authorized shop owners and administrators.',
                'শুধুমাত্র অনুমোদিত দোকানের মালিক ও অ্যাডমিন অ্যাকাউন্ট দিয়ে এখানে প্রবেশ করা যাবে।'
              )}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};
