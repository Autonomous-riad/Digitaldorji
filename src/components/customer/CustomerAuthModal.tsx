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
  Smartphone,
  ShieldCheck,
  Loader2,
} from 'lucide-react';
import {
  LoginValidationSchema,
  RegisterValidationSchema,
  formatZodErrors,
  normalizeBDPhone,
  bdPhoneRegex,
} from '../../utils/validation';
import { toast } from 'sonner';
import { ModalShell } from '../common/ModalShell';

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
  const { login, register, sendPhoneOtp, verifyPhoneOtp, isLoading } = useAuth();
  const { t } = useTailor();

  const [mode, setMode] = useState<'login' | 'register'>(defaultMode);
  const [loginMethod, setLoginMethod] = useState<'phone' | 'email'>('phone');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [name, setName] = useState(prefillName);
  const [phone, setPhone] = useState(prefillPhone);
  const [address, setAddress] = useState('');
  const [gender] = useState<'men' | 'women'>('men');

  // Phone OTP state
  const [otpPhone, setOtpPhone] = useState(prefillPhone);
  const [otpName, setOtpName] = useState(prefillName);
  const [otpCode, setOtpCode] = useState('');
  const [otpSent, setOtpSent] = useState(false);
  const [otpMessage, setOtpMessage] = useState('');
  const [otpSubmitting, setOtpSubmitting] = useState(false);

  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [generalError, setGeneralError] = useState('');

  useEffect(() => {
    if (isOpen) {
      setMode(defaultMode);
      setLoginMethod(defaultMode === 'login' ? 'phone' : 'email');
      if (prefillPhone) {
        setPhone(prefillPhone);
        setOtpPhone(prefillPhone);
      }
      if (prefillName) {
        setName(prefillName);
        setOtpName(prefillName);
      }
      setFieldErrors({});
      setGeneralError('');
      setOtpSent(false);
      setOtpCode('');
      setOtpMessage('');
    }
  }, [isOpen, defaultMode, prefillPhone, prefillName]);

  if (!isOpen) return null;

  const isPhoneLoginFlow = mode === 'login' && loginMethod === 'phone';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFieldErrors({});
    setGeneralError('');

    try {
      if (isPhoneLoginFlow) {
        const normalizedPhone = normalizeBDPhone(otpPhone);
        if (!bdPhoneRegex.test(normalizedPhone)) {
          setFieldErrors({
            otpPhone: t(
              'Please enter a valid 11-digit Bangladeshi mobile number (013–019).',
              'সঠিক ১১ সংখ্যার বাংলাদেশি মোবাইল নম্বর দিন (013–019)।'
            ),
          });
          return;
        }

        if (!otpSent) {
          setOtpSubmitting(true);
          try {
            const res = await sendPhoneOtp(normalizedPhone);
            setOtpSent(true);
            setOtpMessage(
              res.message ||
                t(
                  '6-digit verification code sent to your mobile number.',
                  'আপনার মোবাইলে ৬ সংখ্যার ভেরিফিকেশন কোড পাঠানো হয়েছে।'
                )
            );
            toast.success(t('Verification code sent!', 'ভেরিফিকেশন কোড পাঠানো হয়েছে!'));
          } finally {
            setOtpSubmitting(false);
          }
          return;
        }

        if (!/^\d{6}$/.test(otpCode.trim())) {
          setFieldErrors({
            otpCode: t(
              'Please enter the 6-digit verification code.',
              'অনুগ্রহ করে ৬ সংখ্যার ভেরিফিকেশন কোড দিন।'
            ),
          });
          return;
        }

        setOtpSubmitting(true);
        try {
          await verifyPhoneOtp(normalizedPhone, otpCode.trim(), otpName.trim() || undefined);
          toast.success(t('Signed in successfully!', 'সফলভাবে লগইন হয়েছে!'));
          onClose();
        } finally {
          setOtpSubmitting(false);
        }
        return;
      }

      if (mode === 'login') {
        const parseResult = LoginValidationSchema.safeParse({ email, password });
        if (!parseResult.success) {
          const errors = formatZodErrors(parseResult.error);
          setFieldErrors(errors);
          toast.error(t('Please fix the errors in the login form', 'লগইন ফর্মের ভুলগুলো সংশোধন করুন'));
          return;
        }
        await login(email, password);
        toast.success(t('Signed in successfully!', 'সফলভাবে লগইন হয়েছে!'));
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
      setGeneralError(err.message || 'Authentication error');
      toast.error(err.message || t('Authentication failed', 'প্রবেশাধিকার ব্যর্থ হয়েছে'));
    }
  };

  const busy = isLoading || otpSubmitting;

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
            ? t('Customer Account Sign In', 'গ্রাহক একাউন্ট লগইন')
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
            disabled={busy}
            className="w-full min-h-[44px] py-2.5 px-4 bg-[#2C3A52] hover:bg-[#1E2530] text-[#FCFBF8] font-bold rounded-xl transition-colors cursor-pointer shadow-xs text-xs flex items-center justify-center gap-2 focus-visible:ring-2 focus-visible:ring-[#2C3A52] focus-visible:outline-none disabled:opacity-50"
          >
            {busy && <Loader2 className="w-4 h-4 animate-spin" />}
            {busy
              ? t('Processing...', 'প্রক্রিয়াধীন...')
              : isPhoneLoginFlow
              ? otpSent
                ? t('Verify Code & Sign In', 'কোড যাচাই করে লগইন করুন')
                : t('Send 6-Digit OTP Code', '৬ সংখ্যার ওটিপি পাঠান')
              : mode === 'login'
              ? t('Sign In to My Account', 'লগইন করুন')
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
                  {t('Sign in', 'লগইন করুন')}
                </button>
              </p>
            )}
          </div>
        </div>
      }
    >
      {/* Sign In Method Switcher (Phone OTP vs Email & Password) */}
      {mode === 'login' && (
        <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-[#EFECE6] p-1 border border-[#DCE0E6]">
          <button
            type="button"
            onClick={() => {
              setLoginMethod('phone');
              setFieldErrors({});
              setGeneralError('');
            }}
            className={`min-h-[38px] rounded-lg px-2.5 py-1.5 text-xs font-semibold flex items-center justify-center gap-1.5 transition cursor-pointer ${
              loginMethod === 'phone'
                ? 'bg-[#FCFBF8] text-[#1E2530] shadow-xs'
                : 'text-[#434C5E] hover:text-[#1E2530]'
            }`}
          >
            <Smartphone className="w-3.5 h-3.5" />
            <span>{t('Phone OTP', 'মোবাইল ওটিপি')}</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setLoginMethod('email');
              setFieldErrors({});
              setGeneralError('');
            }}
            className={`min-h-[38px] rounded-lg px-2.5 py-1.5 text-xs font-semibold flex items-center justify-center gap-1.5 transition cursor-pointer ${
              loginMethod === 'email'
                ? 'bg-[#FCFBF8] text-[#1E2530] shadow-xs'
                : 'text-[#434C5E] hover:text-[#1E2530]'
            }`}
          >
            <Mail className="w-3.5 h-3.5" />
            <span>{t('Email & Password', 'ইমেইল ও পাসওয়ার্ড')}</span>
          </button>
        </div>
      )}

      {generalError && (
        <div
          className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-xs text-rose-700 flex items-start gap-2"
          role="alert"
        >
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600" />
          <span>{generalError}</span>
        </div>
      )}

      {isPhoneLoginFlow ? (
        <div className="space-y-3">
          {otpMessage && (
            <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-xl text-xs text-emerald-800 flex items-start gap-2">
              <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5 text-emerald-700" />
              <span>{otpMessage}</span>
            </div>
          )}

          <div>
            <label className="block text-[#1E2530] font-semibold mb-1">
              {t('Mobile Number (Bangladesh)', 'মোবাইল নম্বর (বাংলাদেশ)')}{' '}
              <span className="text-rose-600">*</span>
            </label>
            <div className="relative">
              <Phone className="w-4 h-4 text-[#64748B] absolute left-3 top-3" />
              <input
                type="tel"
                autoComplete="tel"
                disabled={otpSent}
                value={otpPhone}
                onChange={(e) => {
                  setOtpPhone(e.target.value);
                  if (fieldErrors.otpPhone) setFieldErrors((p) => ({ ...p, otpPhone: '' }));
                }}
                placeholder="01712345678"
                className={`w-full min-h-[42px] pl-9 pr-3 py-2 bg-[#F6F4EF] border ${
                  fieldErrors.otpPhone ? 'border-rose-500 ring-1 ring-rose-500/20' : 'border-[#C5CBD4]'
                } rounded-xl text-[#1E2530] disabled:opacity-70 focus:outline-none focus:ring-2 focus:ring-[#2C3A52]`}
              />
            </div>
            {fieldErrors.otpPhone && (
              <p className="text-[11px] text-rose-600 mt-1">{fieldErrors.otpPhone}</p>
            )}
          </div>

          {!otpSent && (
            <div>
              <label className="block text-[#1E2530] font-semibold mb-1">
                {t('Your Name (Optional for new clients)', 'আপনার নাম (নতুন গ্রাহকের জন্য ঐচ্ছিক)')}
              </label>
              <div className="relative">
                <User className="w-4 h-4 text-[#64748B] absolute left-3 top-3" />
                <input
                  type="text"
                  autoComplete="name"
                  value={otpName}
                  onChange={(e) => setOtpName(e.target.value)}
                  placeholder={t('e.g. Tanvir Ahmed', 'যেমন: তানভীর আহমেদ')}
                  className="w-full min-h-[42px] pl-9 pr-3 py-2 bg-[#F6F4EF] border border-[#C5CBD4] rounded-xl text-[#1E2530] focus:outline-none focus:ring-2 focus:ring-[#2C3A52]"
                />
              </div>
            </div>
          )}

          {otpSent && (
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="block text-[#1E2530] font-semibold">
                  {t('6-Digit Verification Code', '৬ সংখ্যার ভেরিফিকেশন কোড')}{' '}
                  <span className="text-rose-600">*</span>
                </label>
                <button
                  type="button"
                  onClick={() => {
                    setOtpSent(false);
                    setOtpCode('');
                    setOtpMessage('');
                  }}
                  className="text-[11px] font-semibold text-[#2C3A52] hover:underline cursor-pointer"
                >
                  {t('Change number', 'নম্বর পরিবর্তন')}
                </button>
              </div>
              <input
                type="text"
                inputMode="numeric"
                maxLength={6}
                autoFocus
                value={otpCode}
                onChange={(e) => {
                  setOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6));
                  if (fieldErrors.otpCode) setFieldErrors((p) => ({ ...p, otpCode: '' }));
                }}
                placeholder="123456"
                className={`w-full min-h-[44px] px-3.5 py-2.5 text-center font-mono text-base tracking-[0.35em] bg-[#F6F4EF] border ${
                  fieldErrors.otpCode ? 'border-rose-500 ring-1 ring-rose-500/20' : 'border-[#C5CBD4]'
                } rounded-xl text-[#1E2530] focus:outline-none focus:ring-2 focus:ring-[#2C3A52]`}
              />
              {fieldErrors.otpCode && (
                <p className="text-[11px] text-rose-600 mt-1">{fieldErrors.otpCode}</p>
              )}
            </div>
          )}
        </div>
      ) : (
        <>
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
                  } rounded-xl text-[#1E2530] focus:outline-none focus:ring-2 focus:ring-[#2C3A52]`}
                />
              </div>
              {fieldErrors.name && <p className="text-[11px] text-rose-600 mt-1">{fieldErrors.name}</p>}
            </div>
          )}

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
                } rounded-xl text-[#1E2530] focus:outline-none focus:ring-2 focus:ring-[#2C3A52]`}
              />
            </div>
            {fieldErrors.email && <p className="text-[11px] text-rose-600 mt-1">{fieldErrors.email}</p>}
          </div>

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
                } rounded-xl text-[#1E2530] focus:outline-none focus:ring-2 focus:ring-[#2C3A52]`}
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
              <p className="text-[11px] text-rose-600 mt-1">{fieldErrors.password}</p>
            )}
          </div>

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
                    } rounded-xl text-[#1E2530] focus:outline-none focus:ring-2 focus:ring-[#2C3A52]`}
                  />
                </div>
                {fieldErrors.phone && (
                  <p className="text-[11px] text-rose-600 mt-1">{fieldErrors.phone}</p>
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
                    className="w-full min-h-[42px] pl-9 pr-3 py-2 bg-[#F6F4EF] border border-[#C5CBD4] rounded-xl text-[#1E2530] focus:outline-none focus:ring-2 focus:ring-[#2C3A52]"
                  />
                </div>
              </div>
            </>
          )}
        </>
      )}
    </ModalShell>
  );
};
