import React, { useEffect, useState, useCallback } from 'react';
import { RefreshCw, ShieldCheck, Clock } from 'lucide-react';
import { authApi, SecurityChallengePayload } from '../../services/api';

interface SecurityChallengeBoxProps {
  scope: 'login' | 'contact' | 'track';
  language?: 'en' | 'bn';
  challenge: SecurityChallengePayload | null;
  onChallengeChange: (challenge: SecurityChallengePayload | null) => void;
  answer: string;
  onAnswerChange: (value: string) => void;
  honeypot?: string;
  onHoneypotChange?: (value: string) => void;
  autoLoad?: boolean;
  retryAfterSeconds?: number;
  dark?: boolean;
  className?: string;
}

export const SecurityChallengeBox: React.FC<SecurityChallengeBoxProps> = ({
  scope,
  language = 'en',
  challenge,
  onChallengeChange,
  answer,
  onAnswerChange,
  honeypot = '',
  onHoneypotChange,
  autoLoad = true,
  retryAfterSeconds = 0,
  dark = false,
  className = '',
}) => {
  const isBn = language === 'bn';
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [countdown, setCountdown] = useState<number>(Math.max(0, Math.floor(retryAfterSeconds)));

  useEffect(() => {
    setCountdown(Math.max(0, Math.floor(retryAfterSeconds)));
  }, [retryAfterSeconds]);

  useEffect(() => {
    if (countdown <= 0) return;
    const timer = window.setInterval(() => {
      setCountdown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [countdown]);

  const fetchChallenge = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const next = await authApi.getChallenge(scope);
      onChallengeChange(next);
      onAnswerChange('');
    } catch {
      setLoadError(
        isBn
          ? 'নিরাপত্তা প্রশ্ন লোড করা যায়নি। পুনরায় চেষ্টা করুন।'
          : 'Could not load security check. Please refresh.'
      );
    } finally {
      setLoading(false);
    }
  }, [scope, isBn, onChallengeChange, onAnswerChange]);

  useEffect(() => {
    if (autoLoad && !challenge) {
      void fetchChallenge();
    }
  }, [autoLoad, challenge, fetchChallenge]);

  return (
    <div
      className={`rounded-xl border p-3.5 ${
        dark
          ? 'border-[#C9A654]/35 bg-[#121720]/80 text-[#F5EFE6]'
          : 'border-[#DCE0E6] bg-[#FAF9F6] text-[#1E2530]'
      } ${className}`}
    >
      {/* Off-screen honeypot input to trap automated bot submissions */}
      {onHoneypotChange && (
        <div
          aria-hidden="true"
          className="absolute -left-[9999px] top-auto h-px w-px overflow-hidden opacity-0 pointer-events-none"
        >
          <label htmlFor={`dd_hp_${scope}`}>Website</label>
          <input
            id={`dd_hp_${scope}`}
            name="website"
            type="text"
            tabIndex={-1}
            autoComplete="off"
            value={honeypot}
            onChange={(e) => onHoneypotChange(e.target.value)}
          />
        </div>
      )}

      <div className="flex items-center justify-between gap-2 mb-2">
        <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider">
          <ShieldCheck className={`w-4 h-4 ${dark ? 'text-[#C9A654]' : 'text-[#8C6D2E]'}`} />
          <span className={dark ? 'text-[#E8D5A7]' : 'text-[#5C4920]'}>
            {isBn ? 'নিরাপত্তা যাচাই' : 'Security Verification'}
          </span>
        </div>
        <button
          type="button"
          onClick={() => void fetchChallenge()}
          disabled={loading}
          className={`inline-flex items-center gap-1 text-xs font-semibold px-2 py-1 rounded-md transition-colors ${
            dark
              ? 'text-[#C9A654] hover:bg-white/10'
              : 'text-[#5C6675] hover:bg-[#ECE8DF] hover:text-[#1E2530]'
          }`}
          title={isBn ? 'নতুন প্রশ্ন' : 'New challenge'}
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          {isBn ? 'নতুন প্রশ্ন' : 'Refresh'}
        </button>
      </div>

      {countdown > 0 && (
        <div
          className={`mb-2.5 flex items-center gap-2 rounded-lg px-3 py-2 text-xs font-semibold ${
            dark
              ? 'bg-amber-950/60 text-amber-200 border border-amber-500/30'
              : 'bg-amber-50 text-amber-800 border border-amber-200'
          }`}
        >
          <Clock className="w-3.5 h-3.5 shrink-0" />
          <span>
            {isBn
              ? `অনুগ্রহ করে ${countdown} সেকেন্ড অপেক্ষা করে আবার চেষ্টা করুন।`
              : `Please wait ${countdown}s before trying again.`}
          </span>
        </div>
      )}

      {loadError ? (
        <p className="text-xs text-red-500 font-medium">{loadError}</p>
      ) : (
        <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
          <div
            className={`flex-1 rounded-lg px-3 py-2 text-sm font-bold ${
              dark
                ? 'bg-[#1D2430] text-[#F8F5EE] border border-white/10'
                : 'bg-white text-[#1E2530] border border-[#DCE0E6]'
            }`}
          >
            {loading || !challenge
              ? isBn
                ? 'প্রশ্ন লোড হচ্ছে...'
                : 'Loading challenge...'
              : isBn
                ? challenge.questionBn
                : challenge.questionEn}
          </div>
          <input
            type="text"
            inputMode="numeric"
            autoComplete="off"
            value={answer}
            onChange={(e) => onAnswerChange(e.target.value)}
            placeholder={isBn ? 'উত্তর লিখুন' : 'Answer'}
            aria-label={isBn ? 'নিরাপত্তা যাচাইয়ের উত্তর' : 'Security verification answer'}
            className={`w-full sm:w-28 px-3 py-2 rounded-lg text-sm font-bold text-center outline-none border transition-all ${
              dark
                ? 'bg-[#0F141D] border-[#C9A654]/40 text-white placeholder-slate-500 focus:border-[#C9A654]'
                : 'bg-white border-[#C8CDD5] text-[#1E2530] placeholder-[#8A94A6] focus:border-[#1E2530]'
            }`}
          />
        </div>
      )}
    </div>
  );
};
