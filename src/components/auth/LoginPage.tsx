import React, { useState, useEffect, useRef } from 'react';
import { useAuth } from '../../context/AuthContext';
import { useRouter } from '../../context/RouterContext';
import { useTailor } from '../../context/TailorContext';
import { authApi, SecurityChallengePayload } from '../../services/api';
import { SecurityChallengeBox } from '../common/SecurityChallengeBox';
import {
  bdPhoneRegex,
  convertBengaliDigitsToAscii,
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
  ArrowRight,
  ArrowLeft,
  AlertCircle,
  Loader2,
  Eye,
  EyeOff,
  ShieldCheck,
  CheckCircle2,
  Globe
} from 'lucide-react';

interface LoginPageProps {
  initialTab?: 'signin' | 'signup';
}

const CLIENT_EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const CLIENT_BD_PHONE_REGEX = /^01[3-9]\d{8}$/;

function normalizeIdentifierPhoneDigits(input: string): string {
  const digits = convertBengaliDigitsToAscii(input).replace(/\D/g, '');
  if (digits.startsWith('880') && digits.length >= 13) return digits.slice(2, 13);
  if (digits.startsWith('1') && digits.length === 10) return '0' + digits;
  return digits;
}

export const LoginPage: React.FC<LoginPageProps> = ({ initialTab = 'signin' }) => {
  const { login, register, isLoading: authLoading } = useAuth();
  const { navigate, goBack, canGoBack, search, previousUrl } = useRouter();
  const { t, lang, setLang } = useTailor();

  const [authTab, setAuthTab] = useState<'signin' | 'signup'>(initialTab);

  useEffect(() => {
    setAuthTab(initialTab);
    setErrorMsg(null);
    setSuccessMsg(null);
    setIsForgotMode(false);
    setResetStep('phone');
  }, [initialTab]);

  // Unified Email or Mobile Number + Password Sign-In States
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [honeypot, setHoneypot] = useState('');
  const [captchaRequired, setCaptchaRequired] = useState(false);
  const [challenge, setChallenge] = useState<SecurityChallengePayload | null>(null);
  const [captchaAnswer, setCaptchaAnswer] = useState('');
  const [retryAfterSeconds, setRetryAfterSeconds] = useState(0);

  // Forgot Password via Phone OTP States
  const [isForgotMode, setIsForgotMode] = useState(false);
  const [resetStep, setResetStep] = useState<'phone' | 'verify'>('phone');
  const [resetPhone, setResetPhone] = useState('');
  const [resetOtp, setResetOtp] = useState('');
  const [resetNewPassword, setResetNewPassword] = useState('');
  const [showResetPassword, setShowResetPassword] = useState(false);
  const [resetCountdown, setResetCountdown] = useState(0);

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

  useEffect(() => {
    if (resetCountdown <= 0) return;
    const timerId = window.setTimeout(() => {
      setResetCountdown((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => window.clearTimeout(timerId);
  }, [resetCountdown]);

  useEffect(() => {
    if (errorMsg && alertRef.current) {
      alertRef.current.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }, [errorMsg]);

  const trimmedIdentifier = identifier.trim();
  const looksLikeEmail = trimmedIdentifier.includes('@');
  const looksLikePhone =
    trimmedIdentifier.length > 0 &&
    !looksLikeEmail &&
    /^[+\d০-৯\s-]+$/.test(trimmedIdentifier);

  // Unified Customer Sign In (Email OR 11-digit BD Mobile + Password)
  const handleSignInSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);

    if (!trimmedIdentifier) {
      setErrorMsg(
        t(
          'Please enter your email address or 11-digit mobile number.',
          'অনুগ্রহ করে আপনার ইমেইল বা ১১-সংখ্যার মোবাইল নম্বর দিন।'
        )
      );
      return;
    }

    if (looksLikeEmail) {
      if (!CLIENT_EMAIL_REGEX.test(trimmedIdentifier.toLowerCase())) {
        setErrorMsg(
          t(
            'Please enter a valid email address.',
            'অনুগ্রহ করে একটি সঠিক ইমেইল ঠিকানা দিন।'
          )
        );
        return;
      }
    } else {
      const normalizedDigits = normalizeIdentifierPhoneDigits(trimmedIdentifier);
      if (!CLIENT_BD_PHONE_REGEX.test(normalizedDigits)) {
        setErrorMsg(
          t(
            'Please enter a valid email address or 11-digit Bangladeshi mobile number (013–019).',
            'অনুগ্রহ করে সঠিক ইমেইল অথবা ১১-সংখ্যার বাংলাদেশি মোবাইল নম্বর দিন (০১৩–০১৯)।'
          )
        );
        return;
      }
    }

    if (!password) {
      setErrorMsg(
        t('Please enter your password.', 'অনুগ্রহ করে আপনার পাসওয়ার্ড দিন।')
      );
      return;
    }

    setSubmitting(true);
    try {
      const loggedInUser = await login(trimmedIdentifier, password, {
        website: honeypot || undefined,
        challengeToken: captchaRequired && challenge ? challenge.challengeToken : undefined,
        captchaAnswer: captchaRequired ? captchaAnswer.trim() : undefined,
      });
      if (loggedInUser.role !== 'customer') {
        setErrorMsg(
          t(
            'Invalid email/phone number or password. Please check your credentials.',
            'ইমেইল/মোবাইল নম্বর অথবা পাসওয়ার্ড সঠিক নয়। অনুগ্রহ করে পুনরায় যাচাই করুন।'
          )
        );
        return;
      }
      navigate(postLoginDestination, { replace: true });
    } catch (err: any) {
      if (err?.status !== 400 && err?.status !== 401 && err?.status !== 403 && err?.status !== 429) {
        console.error('Customer login error:', err);
      }
      const errData = err?.data || {};
      if (errData.captchaRequired) {
        setCaptchaRequired(true);
        if (errData.challenge) {
          setChallenge(errData.challenge);
          setCaptchaAnswer('');
        }
      }
      if (Number(errData.retryAfterSeconds) > 0) {
        setRetryAfterSeconds(Number(errData.retryAfterSeconds));
      }
      setErrorMsg(
        err?.status === 401
          ? t(
              'Invalid email/phone number or password. Please check your credentials.',
              'ইমেইল/মোবাইল নম্বর অথবা পাসওয়ার্ড সঠিক নয়। অনুগ্রহ করে পুনরায় যাচাই করুন।'
            )
          : err?.message ||
            t(
              'Invalid email/phone number or password. Please check your credentials.',
              'ইমেইল/মোবাইল নম্বর অথবা পাসওয়ার্ড সঠিক নয়। অনুগ্রহ করে পুনরায় যাচাই করুন।'
            )
      );
    } finally {
      setSubmitting(false);
    }
  };

  // Send Password Reset OTP via registered customer mobile number
  const handleSendPasswordResetOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);

    const formattedPhone = formatBDPhoneInput(resetPhone);
    if (!bdPhoneRegex.test(formattedPhone)) {
      setErrorMsg(
        t(
          'Please enter a valid 11-digit Bangladeshi mobile number linked to your account.',
          'আপনার অ্যাকাউন্টের সঠিক ১১-সংখ্যার বাংলাদেশি মোবাইল নম্বর দিন।'
        )
      );
      return;
    }

    setResetPhone(formattedPhone);
    setSubmitting(true);
    try {
      const res = await authApi.sendPasswordResetOtp(formattedPhone);
      setResetStep('verify');
      setResetOtp('');
      setResetCountdown(60);
      setSuccessMsg(
        res.message ||
          t(
            `Password reset code sent to ${formattedPhone}.`,
            `${formattedPhone} নম্বরে পাসওয়ার্ড রিসেট কোড পাঠানো হয়েছে।`
          )
      );
    } catch (err: any) {
      setErrorMsg(
        err.message ||
          t(
            'Could not send password reset code. Please check your mobile number.',
            'পাসওয়ার্ড রিসেট কোড পাঠানো যায়নি। অনুগ্রহ করে মোবাইল নম্বর যাচাই করুন।'
          )
      );
    } finally {
      setSubmitting(false);
    }
  };

  // Verify OTP & Set New Password
  const handleVerifyPasswordReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    const cleanOtp = resetOtp.replace(/\D/g, '').trim();
    if (cleanOtp.length !== 6) {
      setErrorMsg(
        t(
          'Please enter the 6-digit reset code sent to your mobile.',
          'আপনার মোবাইলে পাঠানো ৬-সংখ্যার রিসেট কোডটি দিন।'
        )
      );
      return;
    }
    if (resetNewPassword.length < 6) {
      setErrorMsg(
        t(
          'New password must be at least 6 characters long.',
          'নতুন পাসওয়ার্ড কমপক্ষে ৬ অক্ষরের হতে হবে।'
        )
      );
      return;
    }

    setSubmitting(true);
    try {
      await authApi.verifyPasswordResetOtp(resetPhone, cleanOtp, resetNewPassword);
      setIsForgotMode(false);
      setResetStep('phone');
      setResetOtp('');
      setResetNewPassword('');
      setPassword('');
      setSuccessMsg(
        t(
          'Password reset successful! You can now log in with your email or phone number and new password.',
          'পাসওয়ার্ড সফলভাবে পরিবর্তন হয়েছে! এখন আপনার ইমেইল বা মোবাইল নম্বর ও নতুন পাসওয়ার্ড দিয়ে লগইন করুন।'
        )
      );
    } catch (err: any) {
      setErrorMsg(
        err.message ||
          t(
            'Invalid or expired code. Please try again.',
            'ভুল অথবা মেয়াদোত্তীর্ণ কোড। অনুগ্রহ করে আবার চেষ্টা করুন।'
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
      setErrorMsg(
        t(
          'Please enter your full name (at least 2 characters).',
          'অনুগ্রহ করে আপনার পুরো নাম লিখুন (কমপক্ষে ২ অক্ষর)।'
        )
      );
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
      setErrorMsg(
        t(
          'Please enter a valid email address.',
          'অনুগ্রহ করে একটি সঠিক ইমেইল ঠিকানা দিন।'
        )
      );
      return;
    }
    if (regPassword.length < 6) {
      setErrorMsg(
        t(
          'Password must be at least 6 characters long.',
          'পাসওয়ার্ড কমপক্ষে ৬ অক্ষরের হতে হবে।'
        )
      );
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
      if (!err?.status || err.status >= 500) {
        console.error('Customer signup error:', err);
      }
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
    <div className="min-h-screen bg-[#F4F1EA] flex flex-col justify-between py-2.5 sm:py-6 px-3.5 sm:px-6 lg:px-8 font-sans">
      {/* Compact Top Utility Row: Back & Language Toggle */}
      <div className="w-full max-w-md mx-auto flex items-center justify-between gap-2 mb-2 sm:mb-4">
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

          <p className="mt-1.5 sm:mt-2.5 text-sm text-[#434C5E]">
            {authTab === 'signin'
              ? isForgotMode
                ? t(
                    'Verify your registered mobile number to set a new password',
                    'নতুন পাসওয়ার্ড সেট করতে নিবন্ধিত মোবাইল নম্বর যাচাই করুন'
                  )
                : t(
                    'Log in with your email or mobile number and password',
                    'আপনার ইমেইল বা মোবাইল নম্বর ও পাসওয়ার্ড দিয়ে লগইন করুন'
                  )
              : t(
                  'Create a free account for faster checkout & saved measurements',
                  'দ্রুত অর্ডার ও মাপ সংরক্ষণের জন্য নতুন গ্রাহক অ্যাকাউন্ট তৈরি করুন'
                )}
          </p>
        </div>

        <div className="mt-3 sm:mt-5 sm:mx-auto sm:w-full sm:max-w-md">
          <div className="bg-[#FCFBF8] py-4 sm:py-7 px-4 sm:px-8 shadow-lg rounded-2xl sm:rounded-3xl border border-[#DCE0E6]">
            {errorMsg && (
              <div
                ref={alertRef}
                id="login-error-alert"
                role="alert"
                className="mb-3.5 p-3 bg-rose-50 border border-rose-200 rounded-xl sm:rounded-2xl flex items-start gap-2 text-rose-800 text-xs leading-snug"
              >
                <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                <span>{errorMsg}</span>
              </div>
            )}

            {successMsg && (
              <div className="mb-3.5 p-3 bg-emerald-50 border border-emerald-200 rounded-xl sm:rounded-2xl flex items-start gap-2 text-emerald-800 text-xs leading-snug">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                <span>{successMsg}</span>
              </div>
            )}

            {/* =========================================================
                CUSTOMER SIGN IN (Unified Email or Phone + Password)
               ========================================================= */}
            {authTab === 'signin' && (
              <>
                {!isForgotMode ? (
                  <form onSubmit={handleSignInSubmit} className="space-y-4" id="login-form" noValidate>
                    <div>
                      <label htmlFor="login-identifier" className="block text-xs font-semibold text-[#1E2530] mb-1">
                        {t('Email or Mobile Number', 'ইমেইল বা মোবাইল নম্বর')}
                      </label>
                      <div className="relative rounded-xl shadow-2xs">
                        <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-[#5C6677]">
                          {looksLikeEmail ? (
                            <Mail className="w-4 h-4 text-[#2C3A52]" />
                          ) : looksLikePhone ? (
                            <Phone className="w-4 h-4 text-[#2C3A52]" />
                          ) : (
                            <User className="w-4 h-4" />
                          )}
                        </div>
                        <input
                          id="login-identifier"
                          name="identifier"
                          type="text"
                          inputMode="email"
                          autoComplete="username"
                          required
                          value={identifier}
                          onChange={(e) => setIdentifier(e.target.value)}
                          placeholder={t('you@example.com or 01712345678', 'you@example.com অথবা 01712345678')}
                          className="block w-full pl-10 pr-3 py-2.5 text-sm bg-[#F4F1EA] border border-[#C5CBD4] rounded-xl focus:ring-2 focus:ring-[#2C3A52] focus:border-[#2C3A52] focus:bg-[#FCFBF8] text-[#1E2530] placeholder-[#5C6677]/60 outline-none transition-all"
                        />
                      </div>
                    </div>

                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label htmlFor="login-password" className="block text-xs font-semibold text-[#1E2530]">
                          {t('Password', 'পাসওয়ার্ড')}
                        </label>
                        <button
                          type="button"
                          onClick={() => {
                            setIsForgotMode(true);
                            setResetStep('phone');
                            if (looksLikePhone) {
                              setResetPhone(formatBDPhoneInput(trimmedIdentifier));
                            }
                            setErrorMsg(null);
                            setSuccessMsg(null);
                          }}
                          className="text-xs font-semibold text-[#2C3A52] hover:underline cursor-pointer"
                        >
                          {t('Forgot password?', 'পাসওয়ার্ড ভুলে গেছেন?')}
                        </button>
                      </div>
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

                    {/* Off-screen honeypot */}
                    <div aria-hidden="true" className="absolute -left-[9999px] h-px w-px overflow-hidden opacity-0 pointer-events-none">
                      <input
                        type="text"
                        name="website"
                        tabIndex={-1}
                        autoComplete="off"
                        value={honeypot}
                        onChange={(e) => setHoneypot(e.target.value)}
                      />
                    </div>

                    {captchaRequired && (
                      <SecurityChallengeBox
                        scope="login"
                        language={lang}
                        challenge={challenge}
                        onChallengeChange={setChallenge}
                        answer={captchaAnswer}
                        onAnswerChange={setCaptchaAnswer}
                        retryAfterSeconds={retryAfterSeconds}
                      />
                    )}

                    <button
                      type="submit"
                      disabled={submitting || authLoading}
                      id="login-submit-button"
                      className="w-full min-h-[46px] mt-2 py-3 px-4 bg-[#2C3A52] hover:bg-[#1F2A3D] disabled:opacity-60 text-[#FCFBF8] font-bold rounded-xl text-sm flex items-center justify-center gap-2 shadow-xs transition-all cursor-pointer"
                    >
                      {submitting ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin" />
                          <span>{t('Logging in...', 'লগইন হচ্ছে...')}</span>
                        </>
                      ) : (
                        <>
                          <span>{t('Log in', 'লগইন করুন')}</span>
                          <ArrowRight className="w-4 h-4" />
                        </>
                      )}
                    </button>
                  </form>
                ) : (
                  <div className="space-y-4">
                    <div className="flex items-center justify-between gap-2 pb-2 border-b border-[#DCE0E6]">
                      <div>
                        <h2 className="text-base font-bold text-[#1E2530]">
                          {t('Reset Your Password', 'পাসওয়ার্ড রিসেট করুন')}
                        </h2>
                        <p className="text-xs text-[#434C5E]">
                          {t(
                            'Verify your registered mobile number with a 6-digit SMS code.',
                            'আপনার নিবন্ধিত মোবাইল নম্বরে ৬-সংখ্যার কোড দিয়ে নতুন পাসওয়ার্ড সেট করুন।'
                          )}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setIsForgotMode(false);
                          setResetStep('phone');
                          setErrorMsg(null);
                          setSuccessMsg(null);
                        }}
                        className="text-xs font-semibold text-[#2C3A52] hover:underline shrink-0 cursor-pointer"
                      >
                        {t('Back to Log in', 'লগইনে ফিরুন')}
                      </button>
                    </div>

                    {resetStep === 'phone' ? (
                      <form onSubmit={handleSendPasswordResetOtp} className="space-y-4" noValidate>
                        <div>
                          <label htmlFor="reset-phone-input" className="block text-xs font-semibold text-[#1E2530] mb-1">
                            {t('Registered Mobile Number *', 'নিবন্ধিত মোবাইল নম্বর *')}
                          </label>
                          <div className="relative flex items-center rounded-xl shadow-2xs border border-[#C5CBD4] bg-[#F4F1EA] focus-within:ring-2 focus-within:ring-[#2C3A52] focus-within:bg-[#FCFBF8] overflow-hidden">
                            <div className="px-3 py-2.5 bg-[#EFECE6] text-[#1E2530] font-bold text-xs border-r border-[#C5CBD4] flex items-center gap-1 shrink-0">
                              <Phone className="w-3.5 h-3.5 text-[#2C3A52]" />
                              <span>BD</span>
                            </div>
                            <input
                              id="reset-phone-input"
                              type="tel"
                              inputMode="numeric"
                              maxLength={14}
                              required
                              value={resetPhone}
                              onChange={(e) => setResetPhone(formatBDPhoneInput(e.target.value))}
                              placeholder="01712345678"
                              className="block w-full px-3 py-2.5 text-sm bg-transparent text-[#1E2530] placeholder-[#5C6677]/60 outline-none tabular-nums"
                            />
                          </div>
                        </div>

                        <button
                          type="submit"
                          disabled={submitting}
                          className="w-full min-h-[46px] py-3 px-4 bg-[#2C3A52] hover:bg-[#1F2A3D] disabled:opacity-60 text-[#FCFBF8] font-bold rounded-xl text-sm flex items-center justify-center gap-2 shadow-xs transition-all cursor-pointer"
                        >
                          {submitting ? (
                            <>
                              <Loader2 className="w-4 h-4 animate-spin" />
                              <span>{t('Sending Code...', 'কোড পাঠানো হচ্ছে...')}</span>
                            </>
                          ) : (
                            <>
                              <span>{t('Send Password Reset Code', 'রিসেট কোড পাঠান')}</span>
                              <ArrowRight className="w-4 h-4" />
                            </>
                          )}
                        </button>
                      </form>
                    ) : (
                      <form onSubmit={handleVerifyPasswordReset} className="space-y-4" noValidate>
                        <div className="p-3 bg-[#EFECE6] rounded-2xl border border-[#C5CBD4] flex items-center justify-between text-xs">
                          <div>
                            <span className="text-[#434C5E] block">{t('Reset code sent to:', 'কোড পাঠানো হয়েছে:')}</span>
                            <span className="font-bold text-[#1E2530] tabular-nums">{resetPhone}</span>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              setResetStep('phone');
                              setResetOtp('');
                              setErrorMsg(null);
                            }}
                            className="text-xs font-bold text-[#2C3A52] hover:underline cursor-pointer px-2 py-1"
                          >
                            {t('Change', 'পরিবর্তন')}
                          </button>
                        </div>

                        <div>
                          <label htmlFor="reset-otp-input" className="block text-xs font-semibold text-[#1E2530] mb-1">
                            {t('6-Digit Verification Code *', '৬-সংখ্যার কোড *')}
                          </label>
                          <input
                            id="reset-otp-input"
                            type="text"
                            inputMode="numeric"
                            maxLength={6}
                            required
                            value={resetOtp}
                            onChange={(e) => setResetOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
                            placeholder="123456"
                            className="block w-full px-3 py-2.5 text-center text-lg font-mono font-bold tracking-widest bg-[#F4F1EA] border border-[#C5CBD4] rounded-xl focus:ring-2 focus:ring-[#2C3A52] focus:bg-[#FCFBF8] text-[#1E2530] outline-none tabular-nums"
                          />
                        </div>

                        <div>
                          <label htmlFor="reset-new-password" className="block text-xs font-semibold text-[#1E2530] mb-1">
                            {t('New Password (min. 6 characters) *', 'নতুন পাসওয়ার্ড (কমপক্ষে ৬ অক্ষর) *')}
                          </label>
                          <div className="relative rounded-xl shadow-2xs">
                            <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-[#5C6677]">
                              <Lock className="w-4 h-4" />
                            </div>
                            <input
                              id="reset-new-password"
                              type={showResetPassword ? 'text' : 'password'}
                              autoComplete="new-password"
                              required
                              minLength={6}
                              value={resetNewPassword}
                              onChange={(e) => setResetNewPassword(e.target.value)}
                              placeholder={t('Enter new password', 'নতুন পাসওয়ার্ড লিখুন')}
                              className="block w-full pl-10 pr-10 py-2.5 text-sm bg-[#F4F1EA] border border-[#C5CBD4] rounded-xl focus:ring-2 focus:ring-[#2C3A52] focus:bg-[#FCFBF8] text-[#1E2530] outline-none"
                            />
                            <button
                              type="button"
                              onClick={() => setShowResetPassword((prev) => !prev)}
                              className="absolute inset-y-0 right-0 pr-3.5 flex items-center text-[#5C6677] hover:text-[#1E2530] cursor-pointer"
                              aria-label={showResetPassword ? t('Hide password', 'পাসওয়ার্ড লুকান') : t('Show password', 'পাসওয়ার্ড দেখুন')}
                            >
                              {showResetPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                            </button>
                          </div>
                        </div>

                        <div className="flex items-center justify-between text-xs min-h-[24px]">
                          <span className="text-[#434C5E] tabular-nums">
                            {resetCountdown > 0
                              ? t(
                                  `Resend code in ${resetCountdown}s`,
                                  `${toBengaliNumerals(resetCountdown)} সেকেন্ড পর পুনরায় পাঠান`
                                )
                              : t("Didn't receive the code?", 'কোড পাননি?')}
                          </span>
                          {resetCountdown === 0 && (
                            <button
                              type="button"
                              onClick={handleSendPasswordResetOtp}
                              disabled={submitting}
                              className="font-bold text-[#2C3A52] hover:underline cursor-pointer disabled:opacity-50"
                            >
                              {t('Resend Code', 'পুনরায় কোড পাঠান')}
                            </button>
                          )}
                        </div>

                        <button
                          type="submit"
                          disabled={submitting}
                          className="w-full min-h-[46px] py-3 px-4 bg-[#2C3A52] hover:bg-[#1F2A3D] disabled:opacity-60 text-[#FCFBF8] font-bold rounded-xl text-sm flex items-center justify-center gap-2 shadow-xs transition-all cursor-pointer"
                        >
                          {submitting ? (
                            <>
                              <Loader2 className="w-4 h-4 animate-spin" />
                              <span>{t('Updating Password...', 'পাসওয়ার্ড আপডেট হচ্ছে...')}</span>
                            </>
                          ) : (
                            <>
                              <ShieldCheck className="w-4 h-4 text-emerald-300" />
                              <span>{t('Save New Password', 'নতুন পাসওয়ার্ড সংরক্ষণ করুন')}</span>
                            </>
                          )}
                        </button>
                      </form>
                    )}
                  </div>
                )}

                {/* Bottom link to Create Account (/signup) */}
                <div className="mt-6 text-center pt-4 border-t border-[#DCE0E6]">
                  <p className="text-xs text-[#434C5E]">
                    {t("Don't have a customer account yet?", 'কোনো গ্রাহক অ্যাকাউন্ট নেই?')}
                    <button
                      type="button"
                      onClick={() => navigate('/signup')}
                      id="login-to-signup-link"
                      className="block mx-auto mt-1 font-bold text-[#2C3A52] hover:underline underline-offset-2 cursor-pointer"
                    >
                      {t('Create New Account', 'নতুন অ্যাকাউন্ট খুলুন')}
                    </button>
                  </p>
                </div>
              </>
            )}

            {/* =========================================================
                CREATE NEW CUSTOMER ACCOUNT (/signup)
               ========================================================= */}
            {authTab === 'signup' && (
              <>
                <form onSubmit={handleCreateAccount} className="space-y-2.5 sm:space-y-3.5" id="signup-form" noValidate>
                  {/* Full Name */}
                  <div>
                    <label htmlFor="signup-name" className="block text-xs font-semibold text-[#1E2530] mb-0.5 sm:mb-1">
                      {t('Your Full Name *', 'আপনার পুরো নাম *')}
                    </label>
                    <div className="relative rounded-lg sm:rounded-xl shadow-2xs">
                      <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-[#5C6677]">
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
                        className="block w-full pl-9 pr-3 py-2 sm:py-2.5 text-sm bg-[#F4F1EA] border border-[#C5CBD4] rounded-lg sm:rounded-xl focus:ring-2 focus:ring-[#2C3A52] focus:bg-[#FCFBF8] text-[#1E2530] placeholder-[#5C6677]/60 outline-none transition-all"
                      />
                    </div>
                  </div>

                  {/* Mobile Number */}
                  <div>
                    <label htmlFor="signup-phone" className="block text-xs font-semibold text-[#1E2530] mb-0.5 sm:mb-1">
                      {t('Mobile Number (for order updates) *', 'মোবাইল নম্বর (অর্ডার আপডেটের জন্য) *')}
                    </label>
                    <div className="relative rounded-lg sm:rounded-xl shadow-2xs">
                      <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-[#5C6677]">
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
                        className="block w-full pl-9 pr-3 py-2 sm:py-2.5 text-sm bg-[#F4F1EA] border border-[#C5CBD4] rounded-lg sm:rounded-xl focus:ring-2 focus:ring-[#2C3A52] focus:bg-[#FCFBF8] text-[#1E2530] placeholder-[#5C6677]/60 outline-none transition-all tabular-nums"
                      />
                    </div>
                  </div>

                  {/* Email Address */}
                  <div>
                    <label htmlFor="signup-email" className="block text-xs font-semibold text-[#1E2530] mb-0.5 sm:mb-1">
                      {t('Email Address *', 'ইমেইল এড্রেস *')}
                    </label>
                    <div className="relative rounded-lg sm:rounded-xl shadow-2xs">
                      <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-[#5C6677]">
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
                        className="block w-full pl-9 pr-3 py-2 sm:py-2.5 text-sm bg-[#F4F1EA] border border-[#C5CBD4] rounded-lg sm:rounded-xl focus:ring-2 focus:ring-[#2C3A52] focus:bg-[#FCFBF8] text-[#1E2530] placeholder-[#5C6677]/60 outline-none transition-all"
                      />
                    </div>
                  </div>

                  {/* Password */}
                  <div>
                    <label htmlFor="signup-password" className="block text-xs font-semibold text-[#1E2530] mb-0.5 sm:mb-1">
                      {t('Create Password (min. 6 characters) *', 'পাসওয়ার্ড (কমপক্ষে ৬ অক্ষর) *')}
                    </label>
                    <div className="relative rounded-lg sm:rounded-xl shadow-2xs">
                      <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-[#5C6677]">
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
                        className="block w-full pl-9 pr-9 py-2 sm:py-2.5 text-sm bg-[#F4F1EA] border border-[#C5CBD4] rounded-lg sm:rounded-xl focus:ring-2 focus:ring-[#2C3A52] focus:bg-[#FCFBF8] text-[#1E2530] placeholder-[#5C6677]/60 outline-none transition-all"
                      />
                      <button
                        type="button"
                        onClick={() => setShowRegPassword(!showRegPassword)}
                        className="absolute inset-y-0 right-0 pr-3 flex items-center text-[#5C6677] hover:text-[#1E2530] cursor-pointer"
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
                    className="w-full min-h-[40px] sm:min-h-[44px] mt-1 sm:mt-2 py-2 sm:py-2.5 px-4 bg-[#2C3A52] hover:bg-[#1F2A3D] disabled:opacity-60 text-[#FCFBF8] font-bold rounded-lg sm:rounded-xl text-sm flex items-center justify-center gap-1.5 shadow-xs transition-all cursor-pointer"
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

                <div className="mt-3 pt-3 sm:mt-5 sm:pt-4 text-center border-t border-[#DCE0E6]">
                  <p className="text-xs text-[#434C5E]">
                    {t('Already have a customer account?', 'ইতিমধ্যে অ্যাকাউন্ট আছে?')}{' '}
                    <button
                      type="button"
                      onClick={() => navigate('/login')}
                      className="font-bold text-[#2C3A52] hover:underline underline-offset-2 cursor-pointer"
                    >
                      {t('Log in Here', 'লগইন করুন')}
                    </button>
                  </p>
                </div>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Quiet bottom spacer */}
      <div className="h-1 sm:h-4" />
    </div>
  );
};
