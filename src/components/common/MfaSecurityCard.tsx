import React, { useEffect, useState } from 'react';
import {
  ShieldCheck,
  ShieldAlert,
  KeyRound,
  Copy,
  Check,
  Lock,
  Loader2,
  AlertCircle,
  CheckCircle2,
} from 'lucide-react';
import { authApi } from '../../services/api';
import { useAuth } from '../../context/AuthContext';

interface MfaSecurityCardProps {
  language?: 'en' | 'bn';
}

export const MfaSecurityCard: React.FC<MfaSecurityCardProps> = ({ language = 'en' }) => {
  const isBn = language === 'bn';
  const { refreshUser } = useAuth();

  const [loading, setLoading] = useState(true);
  const [mfaEnabled, setMfaEnabled] = useState(false);
  const [mfaEnrolledAt, setMfaEnrolledAt] = useState<string | null>(null);
  const [remainingRecoveryCodes, setRemainingRecoveryCodes] = useState(0);

  const [setupData, setSetupData] = useState<{
    secret: string;
    formattedSecret: string;
    otpauthUri: string;
    issuer: string;
    accountName: string;
  } | null>(null);
  const [verifyCode, setVerifyCode] = useState('');
  const [recoveryCodes, setRecoveryCodes] = useState<string[] | null>(null);

  const [showDisableForm, setShowDisableForm] = useState(false);
  const [disablePassword, setDisablePassword] = useState('');
  const [disableCode, setDisableCode] = useState('');

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const loadStatus = async () => {
    setLoading(true);
    try {
      const res = await authApi.getMfaStatus();
      setMfaEnabled(Boolean(res.mfaEnabled));
      setMfaEnrolledAt(res.mfaEnrolledAt || null);
      setRemainingRecoveryCodes(Number(res.remainingRecoveryCodes || 0));
    } catch {
      // ignore initial load error
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadStatus();
  }, []);

  const copyText = (text: string, label: string) => {
    navigator.clipboard?.writeText(text).then(() => {
      setCopiedKey(label);
      window.setTimeout(() => setCopiedKey(null), 2000);
    }).catch(() => {});
  };

  const handleStartSetup = async () => {
    setBusy(true);
    setError(null);
    setSuccessMsg(null);
    try {
      const res = await authApi.startMfaSetup();
      setSetupData(res);
      setVerifyCode('');
      setRecoveryCodes(null);
    } catch (err: any) {
      setError(err?.message || (isBn ? '২-ধাপ যাচাই শুরু করা যায়নি।' : 'Could not start authenticator setup.'));
    } finally {
      setBusy(false);
    }
  };

  const handleVerifySetup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!verifyCode.trim()) return;
    setBusy(true);
    setError(null);
    setSuccessMsg(null);
    try {
      const res = await authApi.verifyMfaSetup(verifyCode.trim());
      setMfaEnabled(true);
      setSetupData(null);
      setVerifyCode('');
      setRecoveryCodes(res.recoveryCodes || []);
      setRemainingRecoveryCodes((res.recoveryCodes || []).length);
      setMfaEnrolledAt(new Date().toISOString());
      setSuccessMsg(
        isBn
          ? 'অথেনটিকেটর ২-ধাপ যাচাই (MFA) সক্রিয় হয়েছে। নিচের রিকভারি কোডগুলো নিরাপদে সংরক্ষণ করুন।'
          : 'Two-factor authentication (TOTP) is now enabled. Save the one-time recovery codes below safely.'
      );
      await refreshUser();
    } catch (err: any) {
      setError(err?.message || (isBn ? 'কোডটি সঠিক নয়। আবার চেষ্টা করুন।' : 'Invalid verification code. Please try again.'));
    } finally {
      setBusy(false);
    }
  };

  const handleDisable = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setSuccessMsg(null);
    try {
      await authApi.disableMfa(disablePassword, disableCode.trim());
      setMfaEnabled(false);
      setMfaEnrolledAt(null);
      setRemainingRecoveryCodes(0);
      setShowDisableForm(false);
      setDisablePassword('');
      setDisableCode('');
      setRecoveryCodes(null);
      setSuccessMsg(
        isBn ? '২-ধাপ যাচাই (MFA) বন্ধ করা হয়েছে।' : 'Two-factor authentication has been disabled.'
      );
      await refreshUser();
    } catch (err: any) {
      setError(err?.message || (isBn ? 'MFA বন্ধ করা যায়নি।' : 'Could not disable two-factor authentication.'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5 sm:p-6 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <div
            className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
              mfaEnabled ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700'
            }`}
          >
            {mfaEnabled ? <ShieldCheck className="w-5 h-5" /> : <ShieldAlert className="w-5 h-5" />}
          </div>
          <div>
            <h3 className="text-base font-bold text-slate-900">
              {isBn ? 'টু-ফ্যাক্টর অথেনটিকেশন (TOTP MFA)' : 'Two-Factor Authentication (TOTP MFA)'}
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              {isBn
                ? 'Google Authenticator বা Authy অ্যাপ ব্যবহার করে আপনার অ্যাডমিন/স্টাফ অ্যাকাউন্ট সুরক্ষিত করুন।'
                : 'Protect your privileged portal login with Google Authenticator, Authy, or any RFC 6238 TOTP app.'}
            </p>
          </div>
        </div>
        <span
          className={`inline-flex items-center gap-1.5 text-xs font-bold px-2.5 py-1 rounded-md border ${
            mfaEnabled
              ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
              : 'bg-amber-50 text-amber-800 border-amber-200'
          }`}
        >
          {mfaEnabled ? (isBn ? 'সক্রিয়' : 'Enabled') : (isBn ? 'নিষ্ক্রিয়' : 'Not Enrolled')}
        </span>
      </div>

      {error && (
        <div className="flex items-start gap-2 rounded-xl bg-red-50 border border-red-200 px-3.5 py-2.5 text-xs text-red-700 font-medium">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {successMsg && (
        <div className="flex items-start gap-2 rounded-xl bg-emerald-50 border border-emerald-200 px-3.5 py-2.5 text-xs text-emerald-800 font-medium">
          <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{successMsg}</span>
        </div>
      )}

      {loading ? (
        <div className="flex items-center gap-2 text-xs text-slate-500 py-2">
          <Loader2 className="w-4 h-4 animate-spin" />
          <span>{isBn ? 'নিরাপত্তা স্ট্যাটাস লোড হচ্ছে...' : 'Loading MFA status...'}</span>
        </div>
      ) : (
        <>
          {recoveryCodes && recoveryCodes.length > 0 && (
            <div className="rounded-xl border border-amber-300 bg-amber-50/70 p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-bold text-amber-900 uppercase tracking-wider">
                  {isBn ? 'এককালীন রিকভারি কোড (এখনই সংরক্ষণ করুন)' : 'One-Time Recovery Codes (Save Now)'}
                </p>
                <button
                  type="button"
                  onClick={() => copyText(recoveryCodes.join('\n'), 'recovery')}
                  className="inline-flex items-center gap-1 text-xs font-bold text-amber-900 hover:text-amber-700"
                >
                  {copiedKey === 'recovery' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  {copiedKey === 'recovery' ? (isBn ? 'কপি হয়েছে' : 'Copied') : (isBn ? 'সব কপি করুন' : 'Copy All')}
                </button>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {recoveryCodes.map((code) => (
                  <code
                    key={code}
                    className="rounded-lg bg-white border border-amber-200 px-2.5 py-1.5 text-center font-mono text-xs font-bold text-slate-900"
                  >
                    {code}
                  </code>
                ))}
              </div>
              <p className="text-[11px] text-amber-800">
                {isBn
                  ? 'এই কোডগুলো আর পুনরায় দেখানো হবে না। ফোন হারালে প্রতিটি কোড একবার লগইন করতে ব্যবহার করা যাবে।'
                  : 'These codes will not be shown again. Each code can be used once if you lose access to your authenticator app.'}
              </p>
            </div>
          )}

          {!mfaEnabled && !setupData && (
            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <p className="text-xs text-slate-600">
                {isBn
                  ? 'নিরাপত্তার জন্য অ্যাডমিন এবং স্টাফ অ্যাকাউন্টে TOTP MFA চালু করার পরামর্শ দেওয়া হচ্ছে।'
                  : 'Recommended for all Admin and Staff accounts to block credential stuffing and unauthorized access.'}
              </p>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleStartSetup()}
                className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-bold text-white hover:bg-slate-800 disabled:opacity-60 transition-colors"
              >
                {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <KeyRound className="w-4 h-4" />}
                {isBn ? 'অথেনটিকেটর সেটআপ করুন' : 'Set Up Authenticator App'}
              </button>
            </div>
          )}

          {!mfaEnabled && setupData && (
            <form onSubmit={handleVerifySetup} className="space-y-4 rounded-xl border border-slate-200 bg-slate-50/70 p-4">
              <div className="space-y-2">
                <p className="text-xs font-bold text-slate-800">
                  {isBn
                    ? 'ধাপ ১: আপনার অথেনটিকেটর অ্যাপে নিচের সেটআপ কী যোগ করুন (Time-based / TOTP)'
                    : 'Step 1: Add this setup key to Google Authenticator / Authy (Time-based / TOTP)'}
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  <code className="flex-1 min-w-[200px] rounded-lg bg-white border border-slate-200 px-3 py-2 font-mono text-sm font-bold tracking-wider text-slate-900 select-all">
                    {setupData.formattedSecret}
                  </code>
                  <button
                    type="button"
                    onClick={() => copyText(setupData.secret, 'secret')}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-100"
                  >
                    {copiedKey === 'secret' ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                    {copiedKey === 'secret' ? (isBn ? 'কপি হয়েছে' : 'Copied') : (isBn ? 'কী কপি করুন' : 'Copy Key')}
                  </button>
                  <button
                    type="button"
                    onClick={() => copyText(setupData.otpauthUri, 'uri')}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-100"
                  >
                    {copiedKey === 'uri' ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                    {copiedKey === 'uri' ? 'Copied' : 'Copy otpauth URI'}
                  </button>
                </div>
              </div>

              <div className="space-y-2">
                <label className="block text-xs font-bold text-slate-800">
                  {isBn
                    ? 'ধাপ ২: অ্যাপে দেখানো ৬-অঙ্কের কোড লিখে নিশ্চিত করুন'
                    : 'Step 2: Enter the 6-digit code shown in your authenticator app'}
                </label>
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={8}
                    required
                    value={verifyCode}
                    onChange={(e) => setVerifyCode(e.target.value)}
                    placeholder="123456"
                    className="w-40 rounded-lg border border-slate-300 bg-white px-3 py-2 text-center font-mono text-base font-bold tracking-widest text-slate-900 focus:border-slate-900 focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={busy || verifyCode.trim().length < 6}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-800 disabled:opacity-50"
                  >
                    {busy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                    {isBn ? 'যাচাই ও সক্রিয় করুন' : 'Verify & Enable'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setSetupData(null);
                      setError(null);
                    }}
                    className="rounded-lg px-3 py-2 text-xs font-semibold text-slate-600 hover:text-slate-900"
                  >
                    {isBn ? 'বাতিল' : 'Cancel'}
                  </button>
                </div>
              </div>
            </form>
          )}

          {mfaEnabled && (
            <div className="space-y-3 pt-1">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
                <div>
                  <span>
                    {isBn ? 'অবশিষ্ট রিকভারি কোড:' : 'Remaining recovery codes:'}{' '}
                    <strong className="text-slate-900">{remainingRecoveryCodes}</strong>
                  </span>
                  {mfaEnrolledAt && (
                    <span className="ml-3 text-slate-400">
                      {isBn ? 'সক্রিয় হয়েছে:' : 'Enrolled:'}{' '}
                      {new Date(mfaEnrolledAt).toLocaleDateString()}
                    </span>
                  )}
                </div>
                {!showDisableForm && (
                  <button
                    type="button"
                    onClick={() => {
                      setShowDisableForm(true);
                      setError(null);
                    }}
                    className="text-xs font-bold text-red-600 hover:text-red-700 underline"
                  >
                    {isBn ? 'MFA বন্ধ করুন' : 'Disable 2FA'}
                  </button>
                )}
              </div>

              {showDisableForm && (
                <form onSubmit={handleDisable} className="rounded-xl border border-red-200 bg-red-50/60 p-4 space-y-3">
                  <p className="text-xs font-bold text-red-800 flex items-center gap-1.5">
                    <Lock className="w-3.5 h-3.5" />
                    {isBn
                      ? 'MFA বন্ধ করতে বর্তমান পাসওয়ার্ড এবং অথেনটিকেটর/রিকভারি কোড দিন'
                      : 'Confirm your password and a current authenticator or recovery code to disable 2FA'}
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <input
                      type="password"
                      required
                      value={disablePassword}
                      onChange={(e) => setDisablePassword(e.target.value)}
                      placeholder={isBn ? 'বর্তমান পাসওয়ার্ড' : 'Current password'}
                      className="rounded-lg border border-red-200 bg-white px-3 py-2 text-xs text-slate-900 focus:outline-none focus:border-red-500"
                    />
                    <input
                      type="text"
                      required
                      value={disableCode}
                      onChange={(e) => setDisableCode(e.target.value)}
                      placeholder={isBn ? '৬-অঙ্কের কোড বা রিকভারি কোড' : '6-digit TOTP or recovery code'}
                      className="rounded-lg border border-red-200 bg-white px-3 py-2 font-mono text-xs text-slate-900 focus:outline-none focus:border-red-500"
                    />
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="submit"
                      disabled={busy}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-red-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-red-700 disabled:opacity-60"
                    >
                      {busy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                      {isBn ? 'নিশ্চিত করে বন্ধ করুন' : 'Confirm Disable'}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setShowDisableForm(false);
                        setDisablePassword('');
                        setDisableCode('');
                        setError(null);
                      }}
                      className="rounded-lg px-3 py-2 text-xs font-semibold text-slate-600 hover:text-slate-900"
                    >
                      {isBn ? 'বাতিল' : 'Cancel'}
                    </button>
                  </div>
                </form>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
};
