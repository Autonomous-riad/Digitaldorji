import React, { useState, useEffect, useRef } from 'react';
import { useAuth } from '../../context/AuthContext';
import { useRouter } from '../../context/RouterContext';
import { useTailor } from '../../context/TailorContext';
import {
  bdPhoneRegex,
  formatBDPhoneInput,
  normalizeBDPhone,
  resolveSafeAuthRedirect
} from '../../utils/validation';
import { toBengaliNumerals } from '../../utils/currency';
import {
  Scissors,
  Lock,
  Mail,
  Phone,
  User,
  UserPlus,
  LogIn,
  ArrowRight,
  ArrowLeft,
  AlertCircle,
  Loader2,
  Eye,
  EyeOff,
  ShieldCheck,
  CheckCircle2,
  KeyRound,
  Globe
} from 'lucide-react';

interface LoginPageProps {
  initialTab?: 'signin' | 'signup';
}

const CLIENT_EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export const LoginPage: React.FC<LoginPageProps> = ({ initialTab = 'signin' }) => {
  const { login, register, sendPhoneOtp, verifyPhoneOtp, isLoading: authLoading } = useAuth();
  const { navigate, goBack, canGoBack, search, previousUrl } = useRouter();
  const { t, lang, setLang } = useTailor();

  // Primary Mode: Customer Sign In vs Create Customer Account
  const [authTab, setAuthTab] = useState<'signin' | 'signup'>(initialTab);

  // Sign-In Sub-Method: Phone OTP (Primary) or Email/Password
  const [loginMethod, setLoginMethod] = useState<'otp' | 'email'>('otp');

  // Phone OTP States
  const [phone, setPhone] = useState('');
  const [customerName, setCustomerName] = useState('');
  const [otpCode, setOtpCode] = useState('');
  const [otpSent, setOtpSent] = useState(false);
  const [countdown, setCountdown] = useState(0);

  // Email/Password Sign-In States
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  // Create Account (Sign-Up) States
  const [regName, setRegName] = useState('');
  const [regPhone, setRegPhone] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [showRegPassword, setShowRegPassword] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const alertRef = useRef<HTMLDivElement>(null);

  const postLoginDestination = resolveSafeAuthRedirect(search, previousUrl, '/account');

  // Clean, leak-free OTP resend countdown timer
  useEffect(() => {
    if (countdown <= 0) return;
    const timerId = window.setTimeout(() => {
      setCountdown((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => window.clearTimeout(timerId);
  }, [countdown]);

  // Keep error banner visible on smaller mobile viewports
  useEffect(() => {
    if (errorMsg && alertRef.current) {
      alertRef.current.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }, [errorMsg]);

  const resetFeedbackAndOtp = (resetOtpFlow: boolean = false) => {
    setErrorMsg(null);
    setSuccessMsg(null);
    if (resetOtpFlow) {
      setOtpSent(false);
      setOtpCode('');
      setCountdown(0);
    }
  };

  const switchAuthTab = (nextTab: 'signin' | 'signup') => {
    setAuthTab(nextTab);
    resetFeedbackAndOtp(true);
  };

  const switchLoginMethod = (nextMethod: 'otp' | 'email') => {
    setLoginMethod(nextMethod);
    resetFeedbackAndOtp(true);
  };

  const isReservedStaffOrAdminEmail = (value: string) => {
    const clean = value.trim().toLowerCase();
    return (
      clean === 'admin@digitaldorji.com' ||
      clean.startsWith('admin@') ||
      clean.startsWith('master@') ||
      clean.startsWith('staff@') ||
      clean.endsWith('@digitaldorji.com')
    );
  };

  // Request Phone OTP (Customer Only)
  const handleRequestOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);

    const formattedPhone = formatBDPhoneInput(phone);
    if (!bdPhoneRegex.test(formattedPhone)) {
      setErrorMsg(
        t(
          'Please enter a valid 11-digit Bangladeshi mobile number (e.g., 01712345678).',
          'অনুগ্রহ করে সঠিক ১১-সংখ্যার বাংলাদেশি মোবাইল নম্বর দিন (যেমন: 01712345678)।'
        )
      );
      return;
    }

    setPhone(formattedPhone);
    setSubmitting(true);
    try {
      const res = await sendPhoneOtp(formattedPhone);
      setOtpSent(true);
      setOtpCode('');
      setSuccessMsg(
        res.message ||
          t(
            `Verification code sent to ${formattedPhone}`,
            `${formattedPhone} নম্বরে ভেরিফিকেশন কোড পাঠানো হয়েছে।`
          )
      );
      setCountdown(60);
    } catch (err: any) {
      console.error('OTP request error:', err);
      setErrorMsg(
        err.message ||
          t(
            'Failed to send OTP. Please verify your mobile number.',
            'ওটিপি পাঠানো যায়নি। অনুগ্রহ করে মোবাইল নম্বরটি যাচাই করুন।'
          )
      );
    } finally {
      setSubmitting(false);
    }
  };

  // Verify Phone OTP (Customer Only -> returns to previous shopping page or /account)
  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    const cleanOtp = otpCode.replace(/\D/g, '').trim();
    if (cleanOtp.length !== 6) {
      setErrorMsg(
        t(
          'Please enter the 6-digit OTP code sent to your mobile.',
          'আপনার মোবাইলে পাঠানো ৬-সংখ্যার ওটিপি কোডটি দিন।'
        )
      );
      return;
    }

    setSubmitting(true);
    try {
      await verifyPhoneOtp(phone, cleanOtp, customerName.trim());
      navigate(postLoginDestination, { replace: true });
    } catch (err: any) {
      console.error('OTP verification error:', err);
      setErrorMsg(
        err.message ||
          t(
            'Invalid or expired OTP code. Please try again.',
            'ভুল অথবা মেয়াদোত্তীর্ণ ওটিপি কোড। অনুগ্রহ করে আবার চেষ্টা করুন।'
          )
      );
    } finally {
      setSubmitting(false);
    }
  };

  // Customer Email / Password Login (Strictly blocks Master/Staff accounts)
  const handleEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    const trimmedEmail = email.trim().toLowerCase();
    if (!trimmedEmail || !CLIENT_EMAIL_REGEX.test(trimmedEmail)) {
      setErrorMsg(t('Please enter a valid email address.', 'অনুগ্রহ করে একটি সঠিক ইমেইল ঠিকানা দিন।'));
      return;
    }
    if (!password) {
      setErrorMsg(t('Please enter your password.', 'অনুগ্রহ করে আপনার পাসওয়ার্ড দিন।'));
      return;
    }

    if (isReservedStaffOrAdminEmail(trimmedEmail)) {
      setErrorMsg(
        t(
          'This login portal is strictly for Customer accounts. Master & Workshop accounts cannot sign in here.',
          'এই লগইন শুধুমাত্র গ্রাহকদের জন্য। মাস্টার বা অ্যাডমিন অ্যাকাউন্ট এখানে ব্যবহার করা যাবে না।'
        )
      );
      return;
    }

    setSubmitting(true);
    try {
      const loggedInUser = await login(trimmedEmail, password);
      if (loggedInUser.role !== 'customer') {
        setErrorMsg(
          t(
            'This portal is strictly for Customer accounts.',
            'এই পোর্টালটি শুধুমাত্র গ্রাহকদের জন্য।'
          )
        );
        return;
      }
      navigate(postLoginDestination, { replace: true });
    } catch (err: any) {
      console.error('Customer login error:', err);
      setErrorMsg(
        err.message ||
          t(
            'Invalid customer email or password. Please check your credentials.',
            'ইমেইল অথবা পাসওয়ার্ড সঠিক নয়। অনুগ্রহ করে পুনরায় যাচাই করুন।'
          )
      );
    } finally {
      setSubmitting(false);
    }
  };

  // Create New Customer Account (Strictly role === 'customer')
  const handleCreateAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);

    const trimmedName = regName.trim();
    const trimmedEmail = regEmail.trim().toLowerCase();
    const formattedPhone = formatBDPhoneInput(regPhone);
    const normalizedPhone = normalizeBDPhone(formattedPhone);

    if (trimmedName.length < 2) {
      setErrorMsg(t('Please enter your full name (at least 2 characters).', 'অনুগ্রহ করে আপনার পুরো নাম লিখুন (কমপক্ষে ২ অক্ষর)।'));
      return;
    }
    if (!bdPhoneRegex.test(formattedPhone)) {
      setErrorMsg(
        t(
          'Please enter a valid 11-digit Bangladeshi mobile number (013–019).',
          'অনুগ্রহ করে সঠিক ১১-সংখ্যার বাংলাদেশি মোবাইল নম্বর দিন (০১৩–০১৯)।'
        )
      );
      return;
    }
    if (!trimmedEmail || !CLIENT_EMAIL_REGEX.test(trimmedEmail)) {
      setErrorMsg(t('Please enter a valid email address.', 'অনুগ্রহ করে একটি সঠিক ইমেইল ঠিকানা দিন।'));
      return;
    }
    if (isReservedStaffOrAdminEmail(trimmedEmail)) {
      setErrorMsg(
        t(
          'Please use your personal customer email address.',
          'অনুগ্রহ করে আপনার ব্যক্তিগত গ্রাহক ইমেইল ব্যবহার করুন।'
        )
      );
      return;
    }
    if (regPassword.length < 6) {
      setErrorMsg(t('Password must be at least 6 characters long.', 'পাসওয়ার্ড কমপক্ষে ৬ অক্ষরের হতে হবে।'));
      return;
    }

    setSubmitting(true);
    try {
      await register({
        name: trimmedName,
        email: trimmedEmail,
        phone: normalizedPhone,
        password: regPassword,
      });
      navigate(postLoginDestination, { replace: true });
    } catch (err: any) {
      console.error('Customer signup error:', err);
      setErrorMsg(
        err.message ||
          t(
            'Registration failed. Please verify your details and try again.',
            'রেজিস্ট্রেশন সম্পন্ন হয়নি। অনুগ্রহ করে তথ্যগুলো যাচাই করে আবার চেষ্টা করুন।'
          )
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F4F1EA] flex flex-col justify-between py-4 sm:py-8 px-4 sm:px-6 lg:px-8 font-sans">
      {/* Compact Top Utility Row: Back & Language Toggle */}
      <div className="w-full max-w-md mx-auto flex items-center justify-between gap-2 mb-4">
        <button
          type="button"
          onClick={() => goBack('/')}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold text-[#434C5E] hover:text-[#1E2530] bg-[#FCFBF8]/90 border border-[#DCE0E6] transition-colors cursor-pointer min-h-[34px]"
        >
          <ArrowLeft className="w-3.5 h-3.5 shrink-0" />
          <span>{canGoBack ? t('Back', 'পিছনে') : t('Storefront', 'হোম')}</span>
        </button>

        <button
          type="button"
          onClick={() => setLang(lang === 'en' ? 'bn' : 'en')}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold text-[#1E2530] bg-[#FCFBF8] hover:bg-[#EFECE6] border border-[#C5CBD4] shadow-2xs transition-colors cursor-pointer min-h-[34px]"
          title={t('Switch Language', 'ভাষা পরিবর্তন করুন')}
        >
          <Globe className="w-3.5 h-3.5 text-[#2C3A52] shrink-0" />
          <span>{lang === 'en' ? 'বাংলা' : 'EN'}</span>
        </button>
      </div>

      <div className="flex-1 flex flex-col justify-center">
        <div className="sm:mx-auto sm:w-full sm:max-w-md text-center">
          {/* Brand Logo */}
          <button
            type="button"
            onClick={() => navigate('/')}
            className="inline-flex items-center gap-2.5 mx-auto focus:outline-none cursor-pointer group"
            id="login-brand-button"
          >
            <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-2xl bg-[#2C3A52] text-[#FCFBF8] flex items-center justify-center shadow-md group-hover:scale-105 transition-transform">
              <Scissors className="w-5 h-5 text-[#E8ECF2]" />
            </div>
            <span className="text-xl sm:text-2xl font-bold font-serif-title text-[#1E2530] tracking-tight">
              Digital Dorji
            </span>
          </button>

          <h1 className="mt-3 text-2xl sm:text-3xl font-bold tracking-tight text-[#1E2530] font-serif-title">
            {authTab === 'signin'
              ? t('Customer Login', 'গ্রাহক লগইন')
              : t('Create Customer Account', 'নতুন গ্রাহক অ্যাকাউন্ট খুলুন')}
          </h1>
          <p className="mt-1.5 text-xs sm:text-sm text-[#434C5E]">
            {authTab === 'signin'
              ? t(
                  'Sign in to access saved body measurements & live order tracking',
                  'আপনার সেভ করা মাপ ও ব্যক্তিগত অর্ডার দেখতে লগইন করুন'
                )
              : t(
                  'Create a free account for faster checkout & saved measurements',
                  'দ্রুত অর্ডার ও মাপ সংরক্ষণের জন্য নতুন গ্রাহক অ্যাকাউন্ট তৈরি করুন'
                )}
          </p>
        </div>

        <div className="mt-5 sm:mt-6 sm:mx-auto sm:w-full sm:max-w-md">
          <div className="bg-[#FCFBF8] py-6 sm:py-8 px-5 sm:px-9 shadow-lg rounded-3xl border border-[#DCE0E6]">
            {/* Primary Top Switcher: Sign In vs Create New Account */}
            <div className="grid grid-cols-2 bg-[#EFECE6] p-1 rounded-2xl mb-5 border border-[#C5CBD4]">
              <button
                type="button"
                onClick={() => switchAuthTab('signin')}
                className={`min-h-[40px] py-2 px-3 rounded-xl text-xs sm:text-[13px] font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                  authTab === 'signin'
                    ? 'bg-[#2C3A52] text-[#FCFBF8] shadow-xs'
                    : 'text-[#434C5E] hover:text-[#1E2530]'
                }`}
              >
                <LogIn className="w-3.5 h-3.5 shrink-0" />
                <span>{t('Login', 'লগইন করুন')}</span>
              </button>

              <button
                type="button"
                onClick={() => switchAuthTab('signup')}
                id="login-create-account-tab"
                className={`min-h-[40px] py-2 px-3 rounded-xl text-xs sm:text-[13px] font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                  authTab === 'signup'
                    ? 'bg-[#2C3A52] text-[#FCFBF8] shadow-xs'
                    : 'text-[#434C5E] hover:text-[#1E2530]'
                }`}
              >
                <UserPlus className="w-3.5 h-3.5 shrink-0" />
                <span>{t('Create Account', 'নতুন অ্যাকাউন্ট')}</span>
              </button>
            </div>

            {errorMsg && (
              <div
                ref={alertRef}
                id="login-error-alert"
                role="alert"
                className="mb-5 p-3.5 bg-rose-50 border border-rose-200 rounded-2xl flex items-start gap-2.5 text-rose-800 text-xs leading-relaxed"
              >
                <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                <span>{errorMsg}</span>
              </div>
            )}

            {successMsg && (
              <div className="mb-5 p-3.5 bg-emerald-50 border border-emerald-200 rounded-2xl flex items-start gap-2.5 text-emerald-800 text-xs leading-relaxed">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                <span>{successMsg}</span>
              </div>
            )}

            {/* =========================================================
                TAB 1: CUSTOMER SIGN IN (Phone OTP or Email/Password)
               ========================================================= */}
            {authTab === 'signin' && (
              <>
                {/* Sign-in Method Selector: Phone OTP vs Email */}
                <div className="flex bg-[#F4F1EA] p-1 rounded-xl mb-5 border border-[#DCE0E6]">
                  <button
                    type="button"
                    onClick={() => switchLoginMethod('otp')}
                    className={`flex-1 min-h-[38px] py-2 rounded-lg text-xs font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                      loginMethod === 'otp'
                        ? 'bg-[#FCFBF8] text-[#1E2530] shadow-2xs border border-[#C5CBD4]'
                        : 'text-[#434C5E] hover:text-[#1E2530]'
                    }`}
                  >
                    <Phone className="w-3.5 h-3.5 text-[#2C3A52]" />
                    <span>{t('Phone OTP', 'মোবাইল ওটিপি')}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => switchLoginMethod('email')}
                    className={`flex-1 min-h-[38px] py-2 rounded-lg text-xs font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                      loginMethod === 'email'
                        ? 'bg-[#FCFBF8] text-[#1E2530] shadow-2xs border border-[#C5CBD4]'
                        : 'text-[#434C5E] hover:text-[#1E2530]'
                    }`}
                  >
                    <Mail className="w-3.5 h-3.5 text-[#2C3A52]" />
                    <span>{t('Email & Password', 'ইমেইল ও পাসওয়ার্ড')}</span>
                  </button>
                </div>

                {/* METHOD 1: PHONE OTP LOGIN */}
                {loginMethod === 'otp' && (
                  <div className="space-y-4">
                    {!otpSent ? (
                      <form onSubmit={handleRequestOtp} className="space-y-4" noValidate>
                        <div>
                          <label htmlFor="otp-phone-input" className="block text-xs font-semibold text-[#1E2530] mb-1">
                            {t('Bangladesh Mobile Number *', 'মোবাইল নম্বর *')}
                          </label>
                          <div className="relative flex items-center rounded-xl shadow-2xs border border-[#C5CBD4] bg-[#F4F1EA] focus-within:ring-2 focus-within:ring-[#2C3A52] focus-within:bg-[#FCFBF8] overflow-hidden">
                            <div className="px-3 py-2.5 bg-[#EFECE6] text-[#1E2530] font-bold text-xs border-r border-[#C5CBD4] flex items-center gap-1 shrink-0">
                              <Phone className="w-3.5 h-3.5 text-[#2C3A52]" />
                              <span>BD</span>
                            </div>
                            <input
                              id="otp-phone-input"
                              type="tel"
                              inputMode="numeric"
                              autoComplete="tel-national"
                              maxLength={14}
                              required
                              value={phone}
                              onChange={(e) => setPhone(formatBDPhoneInput(e.target.value))}
                              placeholder="01712345678"
                              className="block w-full px-3 py-2.5 text-sm bg-transparent text-[#1E2530] placeholder-[#5C6677]/60 outline-none tabular-nums"
                            />
                          </div>
                          <p className="text-[11px] text-[#434C5E] mt-1">
                            {t(
                              'We will send a 6-digit SMS verification code to your phone.',
                              'আপনার মোবাইলে ৬-সংখ্যার এসএমএস ভেরিফিকেশন কোড পাঠানো হবে।'
                            )}
                          </p>
                        </div>

                        <div>
                          <label htmlFor="otp-name-input" className="block text-xs font-semibold text-[#1E2530] mb-1">
                            {t('Your Name (Optional)', 'আপনার নাম (ঐচ্ছিক)')}
                          </label>
                          <input
                            id="otp-name-input"
                            type="text"
                            autoComplete="name"
                            value={customerName}
                            onChange={(e) => setCustomerName(e.target.value)}
                            placeholder={t('e.g. Tanvir Ahmed', 'যেমন: তানভীর আহমেদ')}
                            className="block w-full px-3.5 py-2.5 text-sm bg-[#F4F1EA] border border-[#C5CBD4] rounded-xl focus:ring-2 focus:ring-[#2C3A52] focus:bg-[#FCFBF8] text-[#1E2530] placeholder-[#5C6677]/60 outline-none"
                          />
                        </div>

                        <button
                          type="submit"
                          disabled={submitting || authLoading}
                          className="w-full min-h-[46px] mt-2 py-3 px-4 bg-[#2C3A52] hover:bg-[#1F2A3D] disabled:opacity-60 text-[#FCFBF8] font-bold rounded-xl text-sm flex items-center justify-center gap-2 shadow-xs transition-all cursor-pointer"
                        >
                          {submitting ? (
                            <>
                              <Loader2 className="w-4 h-4 animate-spin" />
                              <span>{t('Sending OTP...', 'ওটিপি পাঠানো হচ্ছে...')}</span>
                            </>
                          ) : (
                            <>
                              <span>{t('Send Verification OTP', 'ওটিপি কোড পাঠান')}</span>
                              <ArrowRight className="w-4 h-4" />
                            </>
                          )}
                        </button>
                      </form>
                    ) : (
                      <form onSubmit={handleVerifyOtp} className="space-y-4" noValidate>
                        <div className="p-3 bg-[#EFECE6] rounded-2xl border border-[#C5CBD4] flex items-center justify-between text-xs">
                          <div>
                            <span className="text-[#434C5E] block">{t('Sent to:', 'প্রেরিত নম্বর:')}</span>
                            <span className="font-bold text-[#1E2530] tabular-nums">{phone}</span>
                          </div>
                          <button
                            type="button"
                            onClick={() => resetFeedbackAndOtp(true)}
                            className="text-xs font-bold text-[#2C3A52] hover:underline cursor-pointer px-2 py-1"
                          >
                            {t('Change', 'পরিবর্তন')}
                          </button>
                        </div>

                        <div>
                          <label htmlFor="otp-code-input" className="block text-xs font-semibold text-[#1E2530] mb-1">
                            {t('Enter 6-Digit Verification Code *', '৬-ডিজিটের ওটিপি কোড দিন *')}
                          </label>
                          <div className="relative rounded-xl shadow-2xs">
                            <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-[#5C6677]">
                              <KeyRound className="w-4 h-4" />
                            </div>
                            <input
                              id="otp-code-input"
                              type="text"
                              inputMode="numeric"
                              pattern="[0-9]*"
                              autoComplete="one-time-code"
                              maxLength={6}
                              required
                              value={otpCode}
                              onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                              placeholder="••••••"
                              className="block w-full pl-10 pr-3 py-2.5 text-center text-lg font-mono font-bold tracking-widest bg-[#F4F1EA] border border-[#C5CBD4] rounded-xl focus:ring-2 focus:ring-[#2C3A52] focus:bg-[#FCFBF8] text-[#1E2530] outline-none tabular-nums"
                            />
                          </div>
                        </div>

                        <div className="flex items-center justify-between text-xs min-h-[24px]">
                          <span className="text-[#434C5E] tabular-nums">
                            {countdown > 0
                              ? t(
                                  `Resend code in ${countdown}s`,
                                  `${toBengaliNumerals(countdown)} সেকেন্ড পর পুনরায় পাঠান`
                                )
                              : t("Didn't receive the code?", 'কোড পাননি?')}
                          </span>
                          {countdown === 0 && (
                            <button
                              type="button"
                              onClick={handleRequestOtp}
                              disabled={submitting}
                              className="font-bold text-[#2C3A52] hover:underline cursor-pointer disabled:opacity-50"
                            >
                              {t('Resend OTP', 'পুনরায় ওটিপি পাঠান')}
                            </button>
                          )}
                        </div>

                        <button
                          type="submit"
                          disabled={submitting || authLoading}
                          className="w-full min-h-[46px] py-3 px-4 bg-[#2C3A52] hover:bg-[#1F2A3D] disabled:opacity-60 text-[#FCFBF8] font-bold rounded-xl text-sm flex items-center justify-center gap-2 shadow-xs transition-all cursor-pointer"
                        >
                          {submitting ? (
                            <>
                              <Loader2 className="w-4 h-4 animate-spin" />
                              <span>{t('Verifying...', 'যাচাই করা হচ্ছে...')}</span>
                            </>
                          ) : (
                            <>
                              <ShieldCheck className="w-4 h-4 text-emerald-300" />
                              <span>{t('Verify & Sign In', 'যাচাই ও লগইন করুন')}</span>
                            </>
                          )}
                        </button>
                      </form>
                    )}
                  </div>
                )}

                {/* METHOD 2: CUSTOMER EMAIL / PASSWORD */}
                {loginMethod === 'email' && (
                  <form onSubmit={handleEmailSubmit} className="space-y-4" id="login-form" noValidate>
                    <div>
                      <label htmlFor="login-email" className="block text-xs font-semibold text-[#1E2530] mb-1">
                        {t('Customer Email Address', 'গ্রাহকের ইমেইল এড্রেস')}
                      </label>
                      <div className="relative rounded-xl shadow-2xs">
                        <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-[#5C6677]">
                          <Mail className="w-4 h-4" />
                        </div>
                        <input
                          id="login-email"
                          name="email"
                          type="email"
                          autoComplete="email"
                          required
                          value={email}
                          onChange={(e) => setEmail(e.target.value)}
                          placeholder="you@example.com"
                          className="block w-full pl-10 pr-3 py-2.5 text-sm bg-[#F4F1EA] border border-[#C5CBD4] rounded-xl focus:ring-2 focus:ring-[#2C3A52] focus:border-[#2C3A52] focus:bg-[#FCFBF8] text-[#1E2530] placeholder-[#5C6677]/60 outline-none transition-all"
                        />
                      </div>
                    </div>

                    <div>
                      <label htmlFor="login-password" className="block text-xs font-semibold text-[#1E2530] mb-1">
                        {t('Password', 'পাসওয়ার্ড')}
                      </label>
                      <div className="relative rounded-xl shadow-2xs">
                        <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-[#5C6677]">
                          <Lock className="w-4 h-4" />
                        </div>
                        <input
                          id="login-password"
                          name="password"
                          type={showPassword ? 'text' : 'password'}
                          autoComplete="current-password"
                          required
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                          placeholder="••••••••"
                          className="block w-full pl-10 pr-10 py-2.5 text-sm bg-[#F4F1EA] border border-[#C5CBD4] rounded-xl focus:ring-2 focus:ring-[#2C3A52] focus:border-[#2C3A52] focus:bg-[#FCFBF8] text-[#1E2530] placeholder-[#5C6677]/60 outline-none transition-all"
                        />
                        <button
                          type="button"
                          onClick={() => setShowPassword(!showPassword)}
                          className="absolute inset-y-0 right-0 pr-3.5 flex items-center text-[#5C6677] hover:text-[#1E2530] cursor-pointer"
                          aria-label={showPassword ? t('Hide password', 'পাসওয়ার্ড লুকান') : t('Show password', 'পাসওয়ার্ড দেখুন')}
                          title={showPassword ? t('Hide password', 'পাসওয়ার্ড লুকান') : t('Show password', 'পাসওয়ার্ড দেখুন')}
                        >
                          {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                        </button>
                      </div>
                    </div>

                    <button
                      type="submit"
                      disabled={submitting || authLoading}
                      id="login-submit-button"
                      className="w-full min-h-[46px] mt-2 py-3 px-4 bg-[#2C3A52] hover:bg-[#1F2A3D] disabled:opacity-60 text-[#FCFBF8] font-bold rounded-xl text-sm flex items-center justify-center gap-2 shadow-xs transition-all cursor-pointer"
                    >
                      {submitting ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin" />
                          <span>{t('Signing in...', 'লগইন হচ্ছে...')}</span>
                        </>
                      ) : (
                        <>
                          <span>{t('Sign In to Customer Account', 'লগইন করুন')}</span>
                          <ArrowRight className="w-4 h-4" />
                        </>
                      )}
                    </button>
                  </form>
                )}

                {/* Prompt to switch to Create Account */}
                <div className="mt-6 text-center pt-4 border-t border-[#DCE0E6]">
                  <p className="text-xs text-[#434C5E]">
                    {t("Don't have a customer account yet?", 'কোনো গ্রাহক অ্যাকাউন্ট নেই?')}{' '}
                    <button
                      type="button"
                      onClick={() => switchAuthTab('signup')}
                      id="login-to-signup-link"
                      className="font-bold text-[#2C3A52] hover:underline underline-offset-2 cursor-pointer"
                    >
                      {t('Create New Account', 'নতুন অ্যাকাউন্ট খুলুন')}
                    </button>
                  </p>
                </div>
              </>
            )}

            {/* =========================================================
                TAB 2: CREATE NEW CUSTOMER ACCOUNT
               ========================================================= */}
            {authTab === 'signup' && (
              <>
                <form onSubmit={handleCreateAccount} className="space-y-4" id="signup-form" noValidate>
                  {/* Full Name */}
                  <div>
                    <label htmlFor="signup-name" className="block text-xs font-semibold text-[#1E2530] mb-1">
                      {t('Your Full Name *', 'আপনার পুরো নাম *')}
                    </label>
                    <div className="relative rounded-xl shadow-2xs">
                      <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-[#5C6677]">
                        <User className="w-4 h-4" />
                      </div>
                      <input
                        id="signup-name"
                        name="name"
                        type="text"
                        autoComplete="name"
                        required
                        value={regName}
                        onChange={(e) => setRegName(e.target.value)}
                        placeholder={t('e.g. Rahim Chowdhury', 'যেমন: রহিম চৌধুরী')}
                        className="block w-full pl-10 pr-3 py-2.5 text-sm bg-[#F4F1EA] border border-[#C5CBD4] rounded-xl focus:ring-2 focus:ring-[#2C3A52] focus:bg-[#FCFBF8] text-[#1E2530] placeholder-[#5C6677]/60 outline-none transition-all"
                      />
                    </div>
                  </div>

                  {/* Mobile Number */}
                  <div>
                    <label htmlFor="signup-phone" className="block text-xs font-semibold text-[#1E2530] mb-1">
                      {t('Mobile Number (for order updates) *', 'মোবাইল নম্বর (অর্ডার আপডেটের জন্য) *')}
                    </label>
                    <div className="relative rounded-xl shadow-2xs">
                      <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-[#5C6677]">
                        <Phone className="w-4 h-4" />
                      </div>
                      <input
                        id="signup-phone"
                        name="phone"
                        type="tel"
                        inputMode="numeric"
                        autoComplete="tel-national"
                        maxLength={14}
                        required
                        value={regPhone}
                        onChange={(e) => setRegPhone(formatBDPhoneInput(e.target.value))}
                        placeholder="01712345678"
                        className="block w-full pl-10 pr-3 py-2.5 text-sm bg-[#F4F1EA] border border-[#C5CBD4] rounded-xl focus:ring-2 focus:ring-[#2C3A52] focus:bg-[#FCFBF8] text-[#1E2530] placeholder-[#5C6677]/60 outline-none transition-all tabular-nums"
                      />
                    </div>
                  </div>

                  {/* Email Address */}
                  <div>
                    <label htmlFor="signup-email" className="block text-xs font-semibold text-[#1E2530] mb-1">
                      {t('Email Address *', 'ইমেইল এড্রেস *')}
                    </label>
                    <div className="relative rounded-xl shadow-2xs">
                      <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-[#5C6677]">
                        <Mail className="w-4 h-4" />
                      </div>
                      <input
                        id="signup-email"
                        name="email"
                        type="email"
                        autoComplete="email"
                        required
                        value={regEmail}
                        onChange={(e) => setRegEmail(e.target.value)}
                        placeholder="you@example.com"
                        className="block w-full pl-10 pr-3 py-2.5 text-sm bg-[#F4F1EA] border border-[#C5CBD4] rounded-xl focus:ring-2 focus:ring-[#2C3A52] focus:bg-[#FCFBF8] text-[#1E2530] placeholder-[#5C6677]/60 outline-none transition-all"
                      />
                    </div>
                  </div>

                  {/* Password */}
                  <div>
                    <label htmlFor="signup-password" className="block text-xs font-semibold text-[#1E2530] mb-1">
                      {t('Create Password (min. 6 characters) *', 'পাসওয়ার্ড (কমপক্ষে ৬ অক্ষর) *')}
                    </label>
                    <div className="relative rounded-xl shadow-2xs">
                      <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-[#5C6677]">
                        <Lock className="w-4 h-4" />
                      </div>
                      <input
                        id="signup-password"
                        name="password"
                        type={showRegPassword ? 'text' : 'password'}
                        autoComplete="new-password"
                        required
                        minLength={6}
                        value={regPassword}
                        onChange={(e) => setRegPassword(e.target.value)}
                        placeholder={t('At least 6 characters', 'কমপক্ষে ৬ অক্ষরের পাসওয়ার্ড')}
                        className="block w-full pl-10 pr-10 py-2.5 text-sm bg-[#F4F1EA] border border-[#C5CBD4] rounded-xl focus:ring-2 focus:ring-[#2C3A52] focus:bg-[#FCFBF8] text-[#1E2530] placeholder-[#5C6677]/60 outline-none transition-all"
                      />
                      <button
                        type="button"
                        onClick={() => setShowRegPassword(!showRegPassword)}
                        className="absolute inset-y-0 right-0 pr-3.5 flex items-center text-[#5C6677] hover:text-[#1E2530] cursor-pointer"
                        aria-label={showRegPassword ? t('Hide password', 'পাসওয়ার্ড লুকান') : t('Show password', 'পাসওয়ার্ড দেখুন')}
                        title={showRegPassword ? t('Hide password', 'পাসওয়ার্ড লুকান') : t('Show password', 'পাসওয়ার্ড দেখুন')}
                      >
                        {showRegPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={submitting || authLoading}
                    id="signup-submit-button"
                    className="w-full min-h-[46px] mt-2 py-3 px-4 bg-[#2C3A52] hover:bg-[#1F2A3D] disabled:opacity-60 text-[#FCFBF8] font-bold rounded-xl text-sm flex items-center justify-center gap-2 shadow-xs transition-all cursor-pointer"
                  >
                    {submitting ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>{t('Creating Customer Account...', 'অ্যাকাউন্ট তৈরি হচ্ছে...')}</span>
                      </>
                    ) : (
                      <>
                        <UserPlus className="w-4 h-4" />
                        <span>{t('Create Customer Account', 'গ্রাহক অ্যাকাউন্ট তৈরি করুন')}</span>
                      </>
                    )}
                  </button>
                </form>

                <div className="mt-5 text-center pt-4 border-t border-[#DCE0E6]">
                  <p className="text-xs text-[#434C5E]">
                    {t('Already have a customer account?', 'ইতিমধ্যে অ্যাকাউন্ট আছে?')}{' '}
                    <button
                      type="button"
                      onClick={() => switchAuthTab('signin')}
                      className="font-bold text-[#2C3A52] hover:underline underline-offset-2 cursor-pointer"
                    >
                      {t('Sign In Here', 'লগইন করুন')}
                    </button>
                  </p>
                </div>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Quiet bottom spacer */}
      <div className="h-4" />
    </div>
  );
};
