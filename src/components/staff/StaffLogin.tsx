import React, { useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { useTailor } from '../../context/TailorContext';
import { useRouter } from '../../context/RouterContext';
import {
  Mail,
  Lock,
  AlertCircle,
  ArrowLeft,
  ShieldCheck,
  Briefcase,
} from 'lucide-react';

export const StaffLogin: React.FC = () => {
  const { staffLogin, isLoading } = useAuth();
  const { t } = useTailor();
  const { navigate } = useRouter();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [errorMessage, setErrorMessage] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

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
            'Authentication failed: Invalid staff credentials or account inactive.',
            'লগইন ব্যর্থ হয়েছে: সঠিক স্টাফ ইমেইল ও পাসওয়ার্ড দিন।'
          )
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F4F6F5] text-slate-900 flex flex-col justify-center py-10 px-4 sm:px-6 lg:px-8 font-sans">
      <div className="sm:mx-auto sm:w-full sm:max-w-md">
        <button
          type="button"
          onClick={() => navigate('/')}
          className="mb-6 inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-slate-900 transition-colors cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          {t('Back to Storefront', 'স্টোরফ্রন্টে ফিরে যান')}
        </button>

        <div className="flex justify-center">
          <div className="w-14 h-14 rounded-2xl bg-[#115E59] flex items-center justify-center text-white shadow-lg shadow-teal-900/15">
            <Briefcase className="w-7 h-7" />
          </div>
        </div>

        <h1 className="mt-4 text-center text-2xl sm:text-3xl font-bold tracking-tight font-serif-title text-slate-950">
          {t('Digital Dorji Staff Portal', 'ডিজিটাল দর্জি স্টাফ পোর্টাল')}
        </h1>
        <p className="mt-1 text-center text-xs sm:text-sm text-slate-600">
          {t(
            'Dedicated Workspace for Tailors, Order Coordinators & Local Delivery Staff',
            'কারিগর, অর্ডার কো-অর্ডিনেটর ও লোকাল ডেলিভারি স্টাফদের নিজস্ব পোর্টাল'
          )}
        </p>

        <div className="mt-3 flex items-center justify-center gap-2 text-[11px] text-teal-900 bg-teal-50 border border-teal-200 py-1 px-3 rounded-full mx-auto w-fit font-semibold">
          <ShieldCheck className="w-3.5 h-3.5 text-teal-700" />
          <span>{t('Staff-Only Portal (/staff)', 'শুধুমাত্র স্টাফ পোর্টাল (/staff)')}</span>
        </div>
      </div>

      <div className="mt-7 sm:mx-auto sm:w-full sm:max-w-md">
        <div className="bg-white py-7 px-6 shadow-xl shadow-slate-200/60 rounded-2xl border border-slate-200 sm:px-9">
          {errorMessage && (
            <div className="mb-5 p-3.5 bg-rose-50 border border-rose-200 rounded-xl flex items-start gap-2.5 text-xs text-rose-800 font-medium">
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              <span>{errorMessage}</span>
            </div>
          )}

          <form className="space-y-4" onSubmit={handleSubmit}>
            <div>
              <label className="block text-xs font-semibold text-slate-900 mb-1.5">
                {t('Staff Email Address', 'স্টাফ ইমেইল')}
              </label>
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-500">
                  <Mail className="w-4 h-4" />
                </div>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="staff@example.com"
                  className="w-full pl-9 pr-3 py-2.5 bg-slate-50 border border-slate-300 rounded-xl text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-700 focus:border-transparent transition-all"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-900 mb-1.5">
                {t('Password', 'পাসওয়ার্ড')}
              </label>
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-500">
                  <Lock className="w-4 h-4" />
                </div>
                <input
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full pl-9 pr-3 py-2.5 bg-slate-50 border border-slate-300 rounded-xl text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-700 focus:border-transparent transition-all"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={isSubmitting || isLoading}
              className="w-full py-2.5 px-4 bg-[#115E59] hover:bg-[#0F4C48] disabled:opacity-60 text-white text-sm font-bold rounded-xl shadow-sm transition-colors cursor-pointer"
            >
              {isSubmitting
                ? t('Signing in...', 'লগইন হচ্ছে...')
                : t('Sign In to Staff Workspace', 'স্টাফ পোর্টালে প্রবেশ করুন')}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
};
