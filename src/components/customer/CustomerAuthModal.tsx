import React, { useEffect, useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { useTailor } from '../../context/TailorContext';
import {
  Scissors,
  Mail,
  Lock,
  User,
  Phone,
  MapPin,
  AlertCircle,
  Eye,
  EyeOff,
  Loader2,
} from 'lucide-react';
import {
  LoginValidationSchema,
  RegisterValidationSchema,
  formatZodErrors,
  normalizeBDPhone,
} from '../../utils/validation';
import { toast } from 'sonner';
import { ModalShell } from '../common/ModalShell';
import { SecurityChallengePayload } from '../../services/api';
import { SecurityChallengeBox } from '../common/SecurityChallengeBox';

interface CustomerAuthModalProps {
  isOpen: boolean;
  onClose: () => void;
  defaultMode?: 'login' | 'register';
  prefillPhone?: string;
  prefillName?: string;
}

export const CustomerAuthModal: React.FC<CustomerAuthModalProps> = ({
  isOpen,
  onClose,
  defaultMode = 'login',
  prefillPhone = '',
  prefillName = '',
}) => {
  const { login, register, isLoading } = useAuth();
  const { t, lang } = useTailor();

  const [mode, setMode] = useState<'login' | 'register'>(defaultMode);
  const [identifier, setIdentifier] = useState(prefillPhone);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [name, setName] = useState(prefillName);
  const [phone, setPhone] = useState(prefillPhone);
  const [address, setAddress] = useState('');
  const [gender] = useState<'men' | 'women'>('men');

  const [honeypot, setHoneypot] = useState('');
  const [captchaRequired, setCaptchaRequired] = useState(false);
  const [challenge, setChallenge] = useState<SecurityChallengePayload | null>(null);
  const [captchaAnswer, setCaptchaAnswer] = useState('');
  const [retryAfterSeconds, setRetryAfterSeconds] = useState(0);

  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [generalError, setGeneralError] = useState('');

  useEffect(() => {
    if (isOpen) {
      setMode(defaultMode);
      if (prefillPhone) {
        setPhone(prefillPhone);
        setIdentifier(prefillPhone);
      }
      if (prefillName) {
        setName(prefillName);
      }
      setFieldErrors({});
      setGeneralError('');
    }
  }, [isOpen, defaultMode, prefillPhone, prefillName]);

  if (!isOpen) return null;

  const trimmedIdentifier = identifier.trim();
  const looksLikeEmail = trimmedIdentifier.includes('@');
  const looksLikePhone =
    trimmedIdentifier.length > 0 &&
    !looksLikeEmail &&
    /^[+\d০-৯\s-]+$/.test(trimmedIdentifier);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFieldErrors({});
    setGeneralError('');

    try {
      if (mode === 'login') {
        const parseResult = LoginValidationSchema.safeParse({
          identifier: trimmedIdentifier,
          password,
        });
        if (!parseResult.success) {
          const errors = formatZodErrors(parseResult.error);
          setFieldErrors(errors);
          toast.error(t('Please fix the errors in the log in form', 'লগইন ফর্মের ভুলগুলো সংশোধন করুন'));
          return;
        }
        await login(trimmedIdentifier, password, {
          website: honeypot || undefined,
          challengeToken: captchaRequired && challenge ? challenge.challengeToken : undefined,
          captchaAnswer: captchaRequired ? captchaAnswer.trim() : undefined,
        });
        toast.success(t('Logged in successfully!', 'সফলভাবে লগইন হয়েছে!'));
      } else {
        const normalizedPhone = normalizeBDPhone(phone);
        const parseResult = RegisterValidationSchema.safeParse({
          name,
          email,
          password,
          phone: normalizedPhone,
          address,
          gender,
        });
        if (!parseResult.success) {
          const errors = formatZodErrors(parseResult.error);
          setFieldErrors(errors);
          toast.error(
            t('Please fix the errors in the registration form', 'রেজিস্ট্রেশন ফর্মের ভুলগুলো সংশোধন করুন')
          );
          return;
        }
        await register({
          name,
          email,
          password,
          phone: normalizedPhone,
          address,
          gender,
        });
        toast.success(t('Account created successfully!', 'নতুন অ্যাকাউন্ট তৈরি সম্পন্ন হয়েছে!'));
      }
      onClose();
    } catch (err: any) {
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
      setGeneralError(err.message || 'Authentication error');
      toast.error(err.message || t('Authentication failed', 'প্রবেশাধিকার ব্যর্থ হয়েছে'));
    }
  };

  return (
    <ModalShell
      onClose={onClose}
      onSubmit={handleSubmit}
      noValidate
      maxWidthClass="max-w-md"
      backdropClassName="modal-backdrop-dorji"
      panelClassName="bg-[#FCFBF8] border-[#C5CBD4] text-[#1E2530]"
      headerClassName="border-[#DCE0E6] bg-[#FCFBF8]"
      footerClassName="border-[#DCE0E6] bg-[#F6F4EF]"
      closeButtonClassName="text-[#434C5E] hover:text-[#1E2530] hover:bg-[#EFECE6]"
      icon={
        <div className="w-9 h-9 rounded-xl bg-[#2C3A52] text-[#FCFBF8] flex items-center justify-center">
          <Scissors className="w-5 h-5" />
        </div>
      }
      title={
        <span id="auth-modal-title" className="font-serif-title text-[#1E2530]">
          {mode === 'login'
            ? t('Customer Account Log in', 'গ্রাহক একাউন্ট লগইন')
            : t('Create Customer Account', 'নতুন একাউন্ট খুলুন')}
        </span>
      }
      subtitle={t(
        'Manage tailoring orders, saved measurements & pickups',
        'সেলাই অর্ডার ও মাপের প্রোফাইল সংরক্ষণ করুন'
      )}
      bodyClassName="p-5 sm:p-6 space-y-3.5 text-xs"
      footer={
        <div className="space-y-3">
          <button
            type="submit"
            disabled={isLoading}
            className="w-full min-h-[44px] py-2.5 px-4 bg-[#2C3A52] hover:bg-[#1E2530] text-[#FCFBF8] font-bold rounded-xl transition-colors cursor-pointer shadow-xs text-sm flex items-center justify-center gap-2 focus-visible:ring-2 focus-visible:ring-[#2C3A52] focus-visible:outline-none disabled:opacity-50"
          >
            {isLoading && <Loader2 className="w-4 h-4 animate-spin" />}
            {isLoading
              ? t('Processing...', 'প্রক্রিয়াধীন...')
              : mode === 'login'
              ? t('Log in to My Account', 'লগইন করুন')
              : t('Complete Registration', 'রেজিস্ট্রেশন সম্পন্ন করুন')}
          </button>

          <div className="text-center text-xs text-[#434C5E] pt-1 border-t border-[#DCE0E6]">
            {mode === 'login' ? (
              <p>
                {t("Don't have an account yet?", 'এখনও অ্যাকাউন্ট নেই?')}{' '}
                <button
                  type="button"
                  onClick={() => {
                    setMode('register');
                    setFieldErrors({});
                    setGeneralError('');
                  }}
                  className="text-[#2C3A52] font-bold hover:underline cursor-pointer focus-visible:ring-2 focus-visible:ring-[#2C3A52] rounded px-1"
                >
                  {t('Register here', 'রেজিস্ট্রেশন করুন')}
                </button>
              </p>
            ) : (
              <p>
                {t('Already have an account?', 'ইতিমধ্যে অ্যাকাউন্ট আছে?')}{' '}
                <button
                  type="button"
                  onClick={() => {
                    setMode('login');
                    setFieldErrors({});
                    setGeneralError('');
                  }}
                  className="text-[#2C3A52] font-bold hover:underline cursor-pointer focus-visible:ring-2 focus-visible:ring-[#2C3A52] rounded px-1"
                >
                  {t('Log in', 'লগইন করুন')}
                </button>
              </p>
            )}
          </div>
        </div>
      }
    >
      {generalError && (
        <div
          className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-xs text-rose-700 flex items-start gap-2"
          role="alert"
        >
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600" />
          <span>{generalError}</span>
        </div>
      )}

      {mode === 'register' && (
        <div>
          <label className="block text-[#1E2530] font-semibold mb-1">
            {t('Full Name', 'পূর্ণ নাম')} <span className="text-rose-600">*</span>
          </label>
          <div className="relative">
            <User className="w-4 h-4 text-[#64748B] absolute left-3 top-3" />
            <input
              type="text"
              required
              autoComplete="name"
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                if (fieldErrors.name) setFieldErrors((prev) => ({ ...prev, name: '' }));
              }}
              placeholder={t('e.g. Tanvir Ahmed', 'যেমন: তানভীর আহমেদ')}
              className={`w-full min-h-[42px] pl-9 pr-3 py-2 bg-[#F6F4EF] border ${
                fieldErrors.name ? 'border-rose-500 ring-1 ring-rose-500/20' : 'border-[#C5CBD4]'
              } rounded-xl text-sm text-[#1E2530] focus:outline-none focus:ring-2 focus:ring-[#2C3A52]`}
            />
          </div>
          {fieldErrors.name && <p className="text-xs text-rose-600 mt-1">{fieldErrors.name}</p>}
        </div>
      )}

      {mode === 'login' ? (
        <div>
          <label className="block text-[#1E2530] font-semibold mb-1">
            {t('Email or Mobile Number', 'ইমেইল বা মোবাইল নম্বর')} <span className="text-rose-600">*</span>
          </label>
          <div className="relative">
            {looksLikeEmail ? (
              <Mail className="w-4 h-4 text-[#2C3A52] absolute left-3 top-3" />
            ) : looksLikePhone ? (
              <Phone className="w-4 h-4 text-[#2C3A52] absolute left-3 top-3" />
            ) : (
              <User className="w-4 h-4 text-[#64748B] absolute left-3 top-3" />
            )}
            <input
              type="text"
              inputMode="email"
              required
              autoComplete="username"
              value={identifier}
              onChange={(e) => {
                setIdentifier(e.target.value);
                if (fieldErrors.identifier) setFieldErrors((prev) => ({ ...prev, identifier: '' }));
              }}
              placeholder={t('name@example.com or 01712345678', 'name@example.com অথবা 01712345678')}
              className={`w-full min-h-[42px] pl-9 pr-3 py-2 bg-[#F6F4EF] border ${
                fieldErrors.identifier ? 'border-rose-500 ring-1 ring-rose-500/20' : 'border-[#C5CBD4]'
              } rounded-xl text-sm text-[#1E2530] focus:outline-none focus:ring-2 focus:ring-[#2C3A52]`}
            />
          </div>
          {fieldErrors.identifier && (
            <p className="text-xs text-rose-600 mt-1">{fieldErrors.identifier}</p>
          )}
        </div>
      ) : (
        <div>
          <label className="block text-[#1E2530] font-semibold mb-1">
            {t('Email Address', 'ইমেইল অ্যাড্রেস')} <span className="text-rose-600">*</span>
          </label>
          <div className="relative">
            <Mail className="w-4 h-4 text-[#64748B] absolute left-3 top-3" />
            <input
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                if (fieldErrors.email) setFieldErrors((prev) => ({ ...prev, email: '' }));
              }}
              placeholder="name@example.com"
              className={`w-full min-h-[42px] pl-9 pr-3 py-2 bg-[#F6F4EF] border ${
                fieldErrors.email ? 'border-rose-500 ring-1 ring-rose-500/20' : 'border-[#C5CBD4]'
              } rounded-xl text-sm text-[#1E2530] focus:outline-none focus:ring-2 focus:ring-[#2C3A52]`}
            />
          </div>
          {fieldErrors.email && <p className="text-xs text-rose-600 mt-1">{fieldErrors.email}</p>}
        </div>
      )}

      <div>
        <label className="block text-[#1E2530] font-semibold mb-1">
          {t('Password', 'পাসওয়ার্ড')} <span className="text-rose-600">*</span>
        </label>
        <div className="relative">
          <Lock className="w-4 h-4 text-[#64748B] absolute left-3 top-3" />
          <input
            type={showPassword ? 'text' : 'password'}
            required
            autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
            value={password}
            onChange={(e) => {
              setPassword(e.target.value);
              if (fieldErrors.password) setFieldErrors((prev) => ({ ...prev, password: '' }));
            }}
            placeholder="••••••••"
            className={`w-full min-h-[42px] pl-9 pr-10 py-2 bg-[#F6F4EF] border ${
              fieldErrors.password ? 'border-rose-500 ring-1 ring-rose-500/20' : 'border-[#C5CBD4]'
            } rounded-xl text-sm text-[#1E2530] focus:outline-none focus:ring-2 focus:ring-[#2C3A52]`}
          />
          <button
            type="button"
            onClick={() => setShowPassword((prev) => !prev)}
            aria-label={
              showPassword
                ? t('Hide password', 'পাসওয়ার্ড লুকান')
                : t('Show password', 'পাসওয়ার্ড দেখুন')
            }
            className="absolute right-2.5 top-2 p-1.5 rounded-lg text-[#5A6475] hover:text-[#1E2530] cursor-pointer"
          >
            {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
          </button>
        </div>
        {fieldErrors.password && (
          <p className="text-xs text-rose-600 mt-1">{fieldErrors.password}</p>
        )}
      </div>

      {mode === 'login' && (
        <>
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
        </>
      )}

      {mode === 'register' && (
        <>
          <div>
            <label className="block text-[#1E2530] font-semibold mb-1">
              {t('Phone (Mobile / WhatsApp)', 'ফোন নম্বর')} <span className="text-rose-600">*</span>
            </label>
            <div className="relative">
              <Phone className="w-4 h-4 text-[#64748B] absolute left-3 top-3" />
              <input
                type="tel"
                autoComplete="tel"
                value={phone}
                onChange={(e) => {
                  setPhone(e.target.value);
                  if (fieldErrors.phone) setFieldErrors((prev) => ({ ...prev, phone: '' }));
                }}
                placeholder="01712345678"
                className={`w-full min-h-[42px] pl-9 pr-3 py-2 bg-[#F6F4EF] border ${
                  fieldErrors.phone ? 'border-rose-500 ring-1 ring-rose-500/20' : 'border-[#C5CBD4]'
                } rounded-xl text-sm text-[#1E2530] focus:outline-none focus:ring-2 focus:ring-[#2C3A52]`}
              />
            </div>
            {fieldErrors.phone && (
              <p className="text-xs text-rose-600 mt-1">{fieldErrors.phone}</p>
            )}
          </div>
          <div>
            <label className="block text-[#1E2530] font-semibold mb-1">
              {t('Delivery Address in Bangladesh', 'ডেলিভারির ঠিকানা')}
            </label>
            <div className="relative">
              <MapPin className="w-4 h-4 text-[#64748B] absolute left-3 top-3" />
              <input
                type="text"
                autoComplete="street-address"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder={t('House, Road, Area, Chattogram', 'বাসা, রোড, এলাকা, চট্টগ্রাম')}
                className="w-full min-h-[42px] pl-9 pr-3 py-2 bg-[#F6F4EF] border border-[#C5CBD4] rounded-xl text-sm text-[#1E2530] focus:outline-none focus:ring-2 focus:ring-[#2C3A52]"
              />
            </div>
          </div>
        </>
      )}
    </ModalShell>
  );
};
