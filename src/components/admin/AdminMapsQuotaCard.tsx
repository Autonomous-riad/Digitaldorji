import React, { useCallback, useEffect, useState } from 'react';
import { mapsApi, AdminMapsQuotaStats } from '../../services/api';
import { useTailor } from '../../context/TailorContext';
import { toBengaliNumerals } from '../../utils/currency';
import { NumericInput } from '../common/NumericInput';
import { toast } from 'sonner';
import {
  ShieldCheck,
  RefreshCw,
  RotateCcw,
  Users,
  Route,
  MapPin,
  Clock,
  AlertTriangle,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';

interface AdminMapsQuotaCardProps {
  enabled: boolean;
  dailyGlobalLimit: number;
  dailyPerUserLimit: number;
  canEdit: boolean;
  onChange: (patch: {
    mapsQuotaEnabled?: boolean;
    mapsDailyGlobalLimit?: number;
    mapsDailyPerUserLimit?: number;
  }) => void;
}

export const AdminMapsQuotaCard: React.FC<AdminMapsQuotaCardProps> = ({
  enabled,
  dailyGlobalLimit,
  dailyPerUserLimit,
  canEdit,
  onChange,
}) => {
  const { lang, t } = useTailor();
  const isBn = lang === 'bn';
  const fmtNum = (val: number | string) => (isBn ? toBengaliNumerals(val) : String(val));

  const [expanded, setExpanded] = useState(false);
  const [stats, setStats] = useState<AdminMapsQuotaStats | null>(null);
  const [loadingStats, setLoadingStats] = useState(false);
  const [resetting, setResetting] = useState(false);

  const loadStats = useCallback(async () => {
    setLoadingStats(true);
    try {
      const data = await mapsApi.getAdminQuotaStats();
      setStats(data);
    } catch {
      // Non-fatal if stats temporarily unavailable
    } finally {
      setLoadingStats(false);
    }
  }, []);

  useEffect(() => {
    loadStats();
  }, [loadStats]);

  const handleResetToday = async () => {
    if (!canEdit || resetting) return;
    setResetting(true);
    try {
      const res = await mapsApi.resetAdminQuota();
      if (res?.stats) {
        setStats(res.stats);
      } else {
        await loadStats();
      }
      toast.success(
        t(
          "Today's Google Maps daily usage counter has been reset.",
          'আজকের গুগল ম্যাপ দৈনিক ব্যবহারের কাউন্টার রিসেট করা হয়েছে।'
        )
      );
    } catch {
      toast.error(
        t('Failed to reset daily map quota counter.', 'দৈনিক ম্যাপ কোটা কাউন্টার রিসেট করা যায়নি।')
      );
    } finally {
      setResetting(false);
    }
  };

  const effectiveLimit = Math.max(20, Math.min(10000, Number(dailyGlobalLimit || 300)));
  const currentUsed = stats?.globalCount ?? 0;
  const pctUsed = Math.min(100, Math.round((currentUsed / Math.max(1, effectiveLimit)) * 100));
  const isExhausted = enabled && currentUsed >= effectiveLimit;
  const isNearLimit = enabled && pctUsed >= 80 && !isExhausted;

  return (
    <div className="bg-[#FCFBF8] rounded-2xl border border-[#DCE0E6] overflow-hidden">
      {/* Collapsible Header Summary */}
      <button
        type="button"
        onClick={() => setExpanded((v) => !v)}
        aria-expanded={expanded}
        className="w-full min-h-[56px] px-4 sm:px-5 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-[#F6F4EF]/70 transition-colors cursor-pointer"
      >
        <div className="min-w-0">
          <h2 className="text-sm font-bold text-[#0F172A] flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-[#1E293B] shrink-0" />
            <span className="truncate">
              {t('Google Maps Daily Cost Guard & Quota', 'গুগল ম্যাপ দৈনিক খরচ নিয়ন্ত্রণ ও কোটা')}
            </span>
          </h2>
          <p className="text-xs mt-0.5 tabular-nums truncate">
            {isExhausted ? (
              <span className="text-rose-700 font-semibold">
                {t(
                  `Limit reached (${currentUsed}/${effectiveLimit}) · Free fallback active`,
                  `লিমিট পূর্ণ (${fmtNum(currentUsed)}/${fmtNum(effectiveLimit)}) · ফ্রি ফলব্যাক চালু`
                )}
              </span>
            ) : (
              <span className="text-[#475569]">
                {t(
                  `Today ${currentUsed} / ${effectiveLimit} calls (${pctUsed}%) · ${enabled ? 'Guard Active' : 'Guard Paused'}`,
                  `আজ ${fmtNum(currentUsed)} / ${fmtNum(effectiveLimit)} কল (${fmtNum(pctUsed)}%) · ${enabled ? 'কোটা চালু' : 'কোটা বন্ধ'}`
                )}
              </span>
            )}
          </p>
        </div>

        <span className="w-9 h-9 rounded-xl bg-[#F6F4EF] border border-[#DCE0E6] flex items-center justify-center text-[#334155] shrink-0">
          {expanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
        </span>
      </button>

      {expanded && (
        <div className="px-4 sm:px-5 pb-5 pt-3 border-t border-[#EFECE6] space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
            <p className="text-xs text-[#475569] leading-relaxed">
              {t(
                'Cap daily paid Google Maps proxy calls (Routes & Geocoding) and automatically switch checkout to $0 GPS + District/Thana mode when reached.',
                'দৈনিক পেইড গুগল ম্যাপ API কল (Routes ও Geocoding) সীমাবদ্ধ রাখুন। লিমিট পূর্ণ হলে চেকআউট স্বয়ংক্রিয়ভাবে ফ্রি GPS ও জেলা/থানা মোডে চলবে—কোনো অর্ডার বন্ধ হবে না।'
              )}
            </p>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={loadStats}
                disabled={loadingStats}
                className="min-h-[44px] px-3.5 py-2 bg-[#F6F4EF] hover:bg-[#EFECE6] border border-[#C5CBD4] text-[#0F172A] rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loadingStats ? 'animate-spin' : ''}`} />
                <span>{t('Refresh', 'রিফ্রেশ')}</span>
              </button>

              <button
                type="button"
                disabled={!canEdit}
                onClick={() => onChange({ mapsQuotaEnabled: !enabled })}
                className={`min-h-[44px] px-3.5 py-2 rounded-xl text-xs font-bold border transition-colors cursor-pointer disabled:opacity-50 ${
                  enabled
                    ? 'bg-emerald-700 hover:bg-emerald-800 border-emerald-800 text-white'
                    : 'bg-[#EFECE6] hover:bg-[#E2DDD4] border-[#C5CBD4] text-[#334155]'
                }`}
              >
                {enabled ? t('Guard Active', 'কোটা চালু') : t('Guard Paused', 'কোটা বন্ধ')}
              </button>
            </div>
          </div>

          {/* Live Daily Usage Meter */}
          <div className="p-3.5 rounded-xl bg-[#F6F4EF] border border-[#E5E2DC] space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2 font-semibold text-[#0F172A]">
                <span>{t("Today's Paid Map Calls (BST)", 'আজকের পেইড ম্যাপ কল (বাংলাদেশ সময়)')}</span>
                {stats?.dateKeyBst && (
                  <span className="text-[11px] font-mono text-[#64748B]">({stats.dateKeyBst})</span>
                )}
              </div>
              <div className="font-mono font-bold tabular-nums text-[#0F172A]">
                {fmtNum(currentUsed)} / {fmtNum(effectiveLimit)}{' '}
                <span className="text-[#475569]">({fmtNum(pctUsed)}%)</span>
              </div>
            </div>

            <div className="w-full h-2.5 bg-[#E2DDD4] rounded-full overflow-hidden">
              <div
                className={`h-full transition-all duration-300 ${
                  isExhausted
                    ? 'bg-rose-600'
                    : isNearLimit
                    ? 'bg-amber-600'
                    : 'bg-emerald-600'
                }`}
                style={{ width: `${pctUsed}%` }}
              />
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1 text-[11px] text-[#334155]">
              <div className="flex items-center gap-1.5 bg-[#FCFBF8] border border-[#E5E2DC] rounded-lg px-2.5 py-2">
                <Route className="w-3.5 h-3.5 text-[#475569] shrink-0" />
                <span>{t('Routes:', 'রুট:')}</span>
                <span className="font-mono font-bold text-[#0F172A] tabular-nums">
                  {fmtNum(stats?.routeCount ?? 0)}
                </span>
              </div>
              <div className="flex items-center gap-1.5 bg-[#FCFBF8] border border-[#E5E2DC] rounded-lg px-2.5 py-2">
                <MapPin className="w-3.5 h-3.5 text-[#475569] shrink-0" />
                <span>{t('Geocode:', 'জিওকোড:')}</span>
                <span className="font-mono font-bold text-[#0F172A] tabular-nums">
                  {fmtNum(stats?.geocodeCount ?? 0)}
                </span>
              </div>
              <div className="flex items-center gap-1.5 bg-[#FCFBF8] border border-[#E5E2DC] rounded-lg px-2.5 py-2">
                <Users className="w-3.5 h-3.5 text-[#475569] shrink-0" />
                <span>{t('Visitors:', 'ভিজিটর:')}</span>
                <span className="font-mono font-bold text-[#0F172A] tabular-nums">
                  {fmtNum(stats?.uniqueUsersToday ?? 0)}
                </span>
              </div>
              <div className="flex items-center gap-1.5 bg-[#FCFBF8] border border-[#E5E2DC] rounded-lg px-2.5 py-2">
                <Clock className="w-3.5 h-3.5 text-[#475569] shrink-0" />
                <span className="truncate">{t('Resets 12 AM BST', 'রাত ১২টায় রিসেট')}</span>
              </div>
            </div>

            {isExhausted && (
              <div className="flex items-start gap-2 p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-amber-900 text-xs">
                <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                <span>
                  {t(
                    'Daily global cap reached. Checkout is currently running in $0 Free Fallback Mode (GPS + District/Thana) until midnight BST or manual reset.',
                    'দৈনিক গ্লোবাল লিমিট পূর্ণ হয়েছে। রাত ১২টা (BST) বা ম্যানুয়াল রিসেট পর্যন্ত চেকআউট ফ্রি GPS ও জেলা/থানা ফলব্যাক মোডে চলছে।'
                  )}
                </span>
              </div>
            )}
          </div>

          {/* Configurable Limits */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div>
              <label className="block text-[#0F172A] font-semibold mb-1">
                {t('Global Daily API Limit (calls / day)', 'দৈনিক গ্লোবাল API লিমিট (কল / দিন)')}
              </label>
              <NumericInput
                min={20}
                max={10000}
                step={10}
                disabled={!canEdit}
                fallbackOnBlur={300}
                value={dailyGlobalLimit}
                onValueChange={(val) =>
                  onChange({ mapsDailyGlobalLimit: Math.max(20, Math.min(10000, Math.round(val))) })
                }
                className="w-full min-h-[44px] px-3 py-2 bg-[#F6F4EF] border border-[#C5CBD4] rounded-xl text-sm sm:text-xs text-[#0F172A] font-mono tabular-nums focus:outline-none focus:border-[#1E293B] disabled:opacity-60"
              />
              <p className="text-[11px] text-[#64748B] mt-1">
                {t(
                  'Default: 300/day (~9,000/month — stays safely inside Google Maps 10,000 free monthly cap).',
                  'ডিফল্ট: ৩০০/দিন (~৯,০০০/মাস — গুগলের ১০,০০০ ফ্রি মাসিক লিমিটের ভেতরে নিরাপদ)।'
                )}
              </p>
            </div>

            <div>
              <label className="block text-[#0F172A] font-semibold mb-1">
                {t('Per-User Daily Pin Checks (checks / IP / day)', 'প্রতি ইউজার দৈনিক পিন যাচাই (চেক / IP / দিন)')}
              </label>
              <NumericInput
                min={1}
                max={100}
                step={1}
                disabled={!canEdit}
                fallbackOnBlur={7}
                value={dailyPerUserLimit}
                onValueChange={(val) =>
                  onChange({ mapsDailyPerUserLimit: Math.max(1, Math.min(100, Math.round(val))) })
                }
                className="w-full min-h-[44px] px-3 py-2 bg-[#F6F4EF] border border-[#C5CBD4] rounded-xl text-sm sm:text-xs text-[#0F172A] font-mono tabular-nums focus:outline-none focus:border-[#1E293B] disabled:opacity-60"
              />
              <p className="text-[11px] text-[#64748B] mt-1">
                {t(
                  'Default: 7 checks/day per visitor IP. Prevents spam/bots from burning your daily quota.',
                  'ডিফল্ট: প্রতি ভিজিটর IP দিনে ৭ বার। স্প্যাম বা বটের অতিরিক্ত খরচ রোধ করে।'
                )}
              </p>
            </div>
          </div>

          {/* Footer Note & Manual Reset */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pt-2 border-t border-[#E5E2DC] text-[11px] text-[#475569]">
            <span>
              {t(
                'Click the Save button at the bottom after updating daily limit numbers.',
                'লিমিট পরিবর্তন করার পর নিচের সংরক্ষণ বাটনে ক্লিক করে সংরক্ষণ করুন।'
              )}
            </span>
            {canEdit && (
              <button
                type="button"
                onClick={handleResetToday}
                disabled={resetting}
                className="min-h-[44px] px-3.5 py-2 bg-[#FCFBF8] hover:bg-[#EFECE6] border border-[#C5CBD4] text-[#0F172A] rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 shrink-0"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>{resetting ? t('Resetting...', 'রিসেট হচ্ছে...') : t("Reset Today's Counter", 'আজকের কাউন্টার রিসেট')}</span>
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
