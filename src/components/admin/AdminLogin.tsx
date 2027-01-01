import React, { useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { useTailor } from '../../context/TailorContext';
import { useRouter } from '../../context/RouterContext';
import { SecurityChallengePayload } from '../../services/api';
import { SecurityChallengeBox } from '../common/SecurityChallengeBox';
import { Scissors, Mail, Lock, KeyRound, AlertCircle, ArrowLeft, Eye, EyeOff, ShieldCheck } from 'lucide-react';

export const AdminLogin: React.FC = () => {
  const { adminLogin, completeMfaLogin, isLoading, sessionExpiredReason, clearSessionExpiredReason } = useAuth();
  const { lang, setLang, t } = useTailor();
  const { navigate } = useRouter();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Bot & brute-force challenge state
  const [honeypot, setHoneypot] = useState('');
  const [captchaRequired, setCaptchaRequired] = useState(false);
  const [challenge, setChallenge] = useState<SecurityChallengePayload | null>(null);
  const [captchaAnswer, setCaptchaAnswer] = useState('');
  const [retryAfterSeconds, setRetryAfterSeconds] = useState(0);

  // TOTP MFA second-factor step state
  const [mfaChallengeToken, setMfaChallengeToken] = useState<string | null>(null);
  const [mfaCode, setMfaCode] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage('');
    clearSessionExpiredReason();
    setIsSubmitting(true);

    try {
      await adminLogin(email, password, {
        website: honeypot || undefined,
        challengeToken: captchaRequired && challenge ? challenge.challengeToken : undefined,
        captchaAnswer: captchaRequired ? captchaAnswer.trim() : undefined,
      });
      navigate('/admin/dashboard');
    } catch (err: any) {
      if (err?.mfaRequired && err?.mfaChallengeToken) {
        setMfaChallengeToken(err.mfaChallengeToken);
        setMfaCode('');
        setErrorMessage('');
        return;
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
      setErrorMessage(
        err.message ||
          t(
            'Invalid credentials. Please check your email and password.',
            'লগইন ব্যর্থ হয়েছে: ইমেইল বা পাসওয়ার্ড সঠিক নয়।'
          )
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleMfaSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!mfaChallengeToken || !mfaCode.trim()) return;
    setErrorMessage('');
    setIsSubmitting(true);

    try {
      await completeMfaLogin(mfaChallengeToken, mfaCode.trim());
      navigate('/admin/dashboard');
    } catch (err: any) {
      setErrorMessage(
        err.message ||
          t(
            'Invalid verification code. Please check your authenticator app and try again.',
            'যাচাইকরণ কোডটি সঠিক নয়। অনুগ্রহ করে আবার চেষ্টা করুন।'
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
          <div className="w-14 h-14 rounded-2xl bg-[#1E293B] border border-[#0F172A] flex items-center justify-center text-[#FCFBF8] shadow-sm">
            {mfaChallengeToken ? <ShieldCheck className="w-7 h-7" /> : <Scissors className="w-7 h-7" />}
          </div>
        </div>

        <h1 className="mt-4 text-center text-2xl sm:text-3xl font-bold tracking-tight font-serif-title text-[#0F172A]">
          {mfaChallengeToken
            ? t('Two-Factor Verification', 'টু-ফ্যাক্টর যাচাইকরণ')
            : t('Digital Dorji Owner Portal', 'ডিজিটাল দর্জি মালিক পোর্টাল')}
        </h1>
        <p className="mt-1.5 text-center text-xs sm:text-sm text-[#475569]">
          {mfaChallengeToken
            ? t(
                'Enter the 6-digit code from your authenticator app or a one-time recovery code.',
                'আপনার অথেনটিকেটর অ্যাপের ৬-অঙ্কের কোড অথবা রিকভারি কোড লিখুন।'
              )
            : t('Log in to manage orders, workshop & deliveries', 'অর্ডার, সেলাই ওয়ার্কশপ ও ডেলিভারি পরিচালনায় প্রবেশ করুন')}
        </p>
      </div>

      <div className="mt-7 sm:mx-auto sm:w-full sm:max-w-md">
        <div className="bg-[#FCFBF8] py-7 px-5 sm:px-8 rounded-2xl border border-[#DCE0E6] shadow-xs">
          {sessionExpiredReason && !errorMessage && (
            <div className="mb-5 p-3.5 bg-amber-50 border border-amber-200 rounded-xl flex items-start gap-2.5 text-xs text-amber-900 font-medium">
              <AlertCircle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
              <span>
                {sessionExpiredReason === 'IDLE_TIMEOUT'
                  ? t(
                      'Your session timed out due to inactivity. Please sign in again.',
                      'নিষ্ক্রিয়তার কারণে আপনার সেশনের মেয়াদ শেষ হয়েছে। আবার লগইন করুন।'
                    )
                  : t(
                      'Your session has expired. Please sign in again.',
                      'আপনার সেশনের মেয়াদ শেষ হয়েছে। অনুগ্রহ করে আবার লগইন করুন।'
                    )}
              </span>
            </div>
          )}

          {errorMessage && (
            <div className="mb-5 p-3.5 bg-rose-50 border border-rose-200 rounded-xl flex items-start gap-2.5 text-xs text-rose-800 font-medium">
              <AlertCircle className="w-4 h-4 text-rose-700 shrink-0 mt-0.5" />
              <span>{errorMessage}</span>
            </div>
          )}

          {mfaChallengeToken ? (
            <form className="space-y-4" onSubmit={handleMfaSubmit}>
              <div>
                <label htmlFor="admin-mfa-code" className="block text-xs font-semibold text-[#0F172A] mb-1.5">
                  {t('Authenticator or Recovery Code', 'অথেনটিকেটর বা রিকভারি কোড')}
                </label>
                <input
                  id="admin-mfa-code"
                  type="text"
                  required
                  autoFocus
                  autoComplete="one-time-code"
                  value={mfaCode}
                  onChange={(e) => setMfaCode(e.target.value)}
                  placeholder="123456"
                  className="w-full min-h-[48px] px-4 py-2.5 bg-[#F6F4EF] border border-[#C5CBD4] rounded-xl text-center font-mono text-lg font-bold tracking-widest text-[#0F172A] placeholder:text-[#64748B] focus:outline-none focus:bg-[#FCFBF8] focus:border-[#1E293B] focus:ring-2 focus:ring-[#1E293B]/15 transition-all"
                />
              </div>

              <button
                type="submit"
                disabled={isSubmitting || isLoading || !mfaCode.trim()}
                className="w-full min-h-[48px] flex items-center justify-center gap-2 py-3 px-4 bg-[#1E293B] hover:bg-[#0F172A] text-[#FCFBF8] font-semibold text-sm rounded-xl shadow-xs transition-colors cursor-pointer disabled:opacity-50"
              >
                <ShieldCheck className="w-4 h-4" />
                <span>
                  {isSubmitting
                    ? t('Verifying...', 'যাচাই করা হচ্ছে...')
                    : t('Verify & Sign In', 'যাচাই করে প্রবেশ করুন')}
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setMfaChallengeToken(null);
                  setMfaCode('');
                  setErrorMessage('');
                }}
                className="w-full min-h-[40px] text-xs font-semibold text-[#475569] hover:text-[#0F172A] cursor-pointer"
              >
                {t('Use a different account', 'অন্য অ্যাকাউন্ট দিয়ে লগইন করুন')}
              </button>
            </form>
          ) : (
            <form className="space-y-4" onSubmit={handleSubmit}>
              {/* Off-screen honeypot field */}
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

              <div>
                <label htmlFor="admin-email" className="block text-xs font-semibold text-[#0F172A] mb-1.5">
                  {t('Email Address', 'ইমেইল ঠিকানা')}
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
                    placeholder="you@example.com"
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
          )}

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
