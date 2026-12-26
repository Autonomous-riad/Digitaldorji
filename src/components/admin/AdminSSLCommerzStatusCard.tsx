import React, { useEffect, useState } from 'react';
import {
  ShieldCheck,
  RefreshCw,
  Copy,
  Check,
  CheckCircle2,
  AlertTriangle,
  Globe,
  Lock,
} from 'lucide-react';
import { paymentApi, SSLCommerzGatewayStatusResponse } from '../../services/api';
import { useTailor } from '../../context/TailorContext';
import { toast } from 'sonner';

export const AdminSSLCommerzStatusCard: React.FC = () => {
  const { t } = useTailor();
  const [status, setStatus] = useState<SSLCommerzGatewayStatusResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [probing, setProbing] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [showAllCallbacks, setShowAllCallbacks] = useState(false);

  const loadStatus = async (probe = false) => {
    if (probe) {
      setProbing(true);
    } else {
      setLoading(true);
    }
    try {
      const res = await paymentApi.getGatewayStatus(probe);
      setStatus(res);
      if (probe && res.probe) {
        if (res.probe.reachable) {
          toast.success(t(res.probe.messageEn, res.probe.messageBn));
        } else {
          toast.error(t(res.probe.messageEn, res.probe.messageBn));
        }
      }
    } catch (err: any) {
      if (probe) {
        toast.error(
          err?.message ||
            t('Could not verify SSLCommerz setup.', 'SSLCommerz সংযোগ যাচাই করা যায়নি।')
        );
      }
    } finally {
      setLoading(false);
      setProbing(false);
    }
  };

  useEffect(() => {
    loadStatus(false);
  }, []);

  const handleCopy = async (key: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      toast.success(t('Copied to clipboard', 'ক্লিপবোর্ডে কপি হয়েছে'));
      setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 2000);
    } catch {
      toast.error(t('Could not copy URL', 'ইউআরএল কপি করা যায়নি'));
    }
  };

  const modeLabel = !status
    ? ''
    : status.mode === 'live'
    ? t('Live Merchant Mode', 'লাইভ মার্চেন্ট মোড')
    : status.mode === 'official_sandbox'
    ? t('Official SSLCommerz Sandbox', 'অফিশিয়াল SSLCommerz স্যান্ডবক্স')
    : t('Local Dev Simulation', 'লোকাল ডেভ সিমুলেশন');

  const modeAccentClass = !status
    ? 'text-[#334155]'
    : status.mode === 'live'
    ? 'text-emerald-700'
    : status.mode === 'official_sandbox'
    ? 'text-amber-800'
    : 'text-[#334155]';

  return (
    <section className="bg-[#FCFBF8] rounded-2xl border border-[#DCE0E6] p-5 sm:p-6 space-y-4">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-base font-bold text-[#0F172A] flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-[#1E293B] shrink-0" />
            <span>{t('SSLCommerz Payment Gateway', 'SSLCommerz পেমেন্ট গেটওয়ে')}</span>
          </h2>
          <p className="text-xs text-[#475569] mt-0.5">
            {t(
              'Read-only gateway status and callback URLs for your Official Sandbox or Live SSLCommerz merchant account.',
              'অফিশিয়াল স্যান্ডবক্স বা লাইভ SSLCommerz মার্চেন্ট অ্যাকাউন্টের বর্তমান অবস্থা ও কলব্যাক ইউআরএল।'
            )}
          </p>
        </div>

        <button
          type="button"
          disabled={loading || probing}
          onClick={() => loadStatus(true)}
          className="min-h-[42px] px-3.5 py-2 rounded-xl bg-[#F6F4EF] hover:bg-[#EFECE6] border border-[#C5CBD4] text-[#0F172A] text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 transition-colors shrink-0"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${probing ? 'animate-spin' : ''}`} />
          <span>
            {probing
              ? t('Verifying...', 'যাচাই হচ্ছে...')
              : t('Verify Setup', 'সংযোগ যাচাই করুন')}
          </span>
        </button>
      </div>

      {loading ? (
        <div className="rounded-xl border border-[#DCE0E6] bg-[#F6F4EF] p-4 text-xs text-[#64748B]">
          {t('Checking SSLCommerz gateway readiness...', 'SSLCommerz গেটওয়ে স্ট্যাটাস লোড হচ্ছে...')}
        </div>
      ) : !status ? (
        <div className="rounded-xl border border-[#DCE0E6] bg-[#F6F4EF] p-4 text-xs text-[#64748B]">
          {t('Gateway status is only visible to Shop Admin or Managers.', 'গেটওয়ে স্ট্যাটাস শুধুমাত্র অ্যাডমিন বা ম্যানেজারের জন্য দৃশ্যমান।')}
        </div>
      ) : (
        <>
          {/* Mode & Readiness Summary */}
          <div className="rounded-xl border border-[#DCE0E6] bg-[#F6F4EF] p-4 space-y-2.5 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <span className={`font-bold ${modeAccentClass}`}>{modeLabel}</span>
                <span className="text-[#94A3B8]" aria-hidden="true">·</span>
                <span className="font-mono tabular-nums text-[#334155]">
                  {t('Store ID:', 'স্টোর আইডি:')} {status.storeIdMasked}
                </span>
                <span className="text-[#94A3B8]" aria-hidden="true">·</span>
                <span className="font-mono tabular-nums font-semibold text-[#0F172A]">
                  {status.currency}
                </span>
              </div>
            </div>

            {/* Quiet dot-separated readiness line */}
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 pt-1 border-t border-[#DCE0E6] text-[11px]">
              <span
                className={`inline-flex items-center gap-1 font-semibold ${
                  status.hasStoreId ? 'text-emerald-700' : 'text-amber-800'
                }`}
              >
                {status.hasStoreId ? (
                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                ) : (
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                )}
                <span>
                  {status.hasStoreId
                    ? t('Store ID configured', 'Store ID সেট আছে')
                    : t('Store ID not set', 'Store ID সেট নেই')}
                </span>
              </span>

              <span className="text-[#94A3B8]" aria-hidden="true">·</span>

              <span
                className={`inline-flex items-center gap-1 font-semibold ${
                  status.hasStorePasswd ? 'text-emerald-700' : 'text-amber-800'
                }`}
              >
                {status.hasStorePasswd ? (
                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                ) : (
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                )}
                <span>
                  {status.hasStorePasswd
                    ? t('Store Password configured', 'Store Password সেট আছে')
                    : t('Store Password not set', 'Store Password সেট নেই')}
                </span>
              </span>

              <span className="text-[#94A3B8]" aria-hidden="true">·</span>

              <span
                className={`inline-flex items-center gap-1 font-semibold ${
                  status.httpsReady ? 'text-emerald-700' : 'text-amber-800'
                }`}
              >
                <Globe className="w-3.5 h-3.5 shrink-0" />
                <span>
                  {status.httpsReady
                    ? t('HTTPS Callback Ready', 'HTTPS কলব্যাক প্রস্তুত')
                    : t('HTTPS needed for Live IPN', 'লাইভ IPN-এর জন্য HTTPS প্রয়োজন')}
                </span>
              </span>
            </div>

            {status.probe && (
              <div
                className={`pt-2 border-t border-[#DCE0E6] text-xs font-medium ${
                  status.probe.reachable ? 'text-emerald-800' : 'text-rose-700'
                }`}
              >
                {t(status.probe.messageEn, status.probe.messageBn)}
              </div>
            )}
          </div>

          {/* Copyable IPN & Callback URLs */}
          <div className="rounded-xl border border-[#DCE0E6] bg-[#FCFBF8] divide-y divide-[#EFECE6] text-xs">
            <div className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
              <div className="min-w-0">
                <p className="text-[11px] font-bold uppercase tracking-wider text-[#475569]">
                  {t('IPN Webhook URL (Register in SSLCommerz Portal)', 'IPN ওয়েবহুক ইউআরএল (SSLCommerz পোর্টালে যুক্ত করুন)')}
                </p>
                <p className="font-mono text-xs text-[#0F172A] break-all mt-0.5">
                  {status.callbackUrls.ipn}
                </p>
              </div>
              <button
                type="button"
                onClick={() => handleCopy('ipn', status.callbackUrls.ipn)}
                className="min-h-[38px] px-3 py-1.5 rounded-xl bg-[#F6F4EF] hover:bg-[#EFECE6] border border-[#C5CBD4] text-[#0F172A] text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer shrink-0 transition-colors"
              >
                {copiedKey === 'ipn' ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-700" />
                    <span>{t('Copied', 'কপি হয়েছে')}</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    <span>{t('Copy IPN URL', 'IPN কপি করুন')}</span>
                  </>
                )}
              </button>
            </div>

            <div className="px-3.5 py-2.5 bg-[#F6F4EF]/60 flex items-center justify-between">
              <span className="text-[11px] font-semibold text-[#475569]">
                {t('Return Callback URLs (Success / Fail / Cancel)', 'রিটার্ন কলব্যাক ইউআরএল (Success / Fail / Cancel)')}
              </span>
              <button
                type="button"
                onClick={() => setShowAllCallbacks((prev) => !prev)}
                className="text-xs font-semibold text-[#1E293B] hover:underline cursor-pointer"
              >
                {showAllCallbacks ? t('Hide', 'লুকান') : t('Show URLs', 'ইউআরএল দেখুন')}
              </button>
            </div>

            {showAllCallbacks && (
              <div className="p-3.5 space-y-2.5 bg-[#FCFBF8]">
                {(
                  [
                    { key: 'success', labelEn: 'Success URL', labelBn: 'সাকসেস ইউআরএল', url: status.callbackUrls.success },
                    { key: 'fail', labelEn: 'Fail URL', labelBn: 'ফেইল ইউআরএল', url: status.callbackUrls.fail },
                    { key: 'cancel', labelEn: 'Cancel URL', labelBn: 'ক্যানসেল ইউআরএল', url: status.callbackUrls.cancel },
                  ] as const
                ).map((item) => (
                  <div
                    key={item.key}
                    className="flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <span className="text-[11px] font-semibold text-[#475569] block">
                        {t(item.labelEn, item.labelBn)}
                      </span>
                      <span className="font-mono text-[11px] text-[#0F172A] break-all">
                        {item.url}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleCopy(item.key, item.url)}
                      className="min-h-[34px] px-2.5 py-1 rounded-lg bg-[#F6F4EF] hover:bg-[#EFECE6] border border-[#DCE0E6] text-[#334155] text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer shrink-0"
                    >
                      {copiedKey === item.key ? (
                        <Check className="w-3 h-3 text-emerald-700" />
                      ) : (
                        <Copy className="w-3 h-3" />
                      )}
                      <span>{copiedKey === item.key ? t('Copied', 'কপি') : t('Copy', 'কপি')}</span>
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Server-Managed Credentials Note */}
          <div className="flex items-start gap-2 text-[11px] text-[#475569] leading-relaxed">
            <Lock className="w-3.5 h-3.5 text-[#64748B] shrink-0 mt-0.5" />
            <p>
              {t(
                'Credentials stay strictly on the server. Set SSLCOMMERZ_STORE_ID, SSLCOMMERZ_STORE_PASSWD, and SSLCOMMERZ_IS_LIVE (false for Official Sandbox, true for Live) in your server environment variables.',
                'নিরাপত্তার জন্য স্টোর আইডি ও পাসওয়ার্ড সার্ভারেই সংরক্ষিত থাকে। অফিশিয়াল স্যান্ডবক্স বা লাইভ চালু করতে সার্ভার এনভায়রনমেন্টে SSLCOMMERZ_STORE_ID, SSLCOMMERZ_STORE_PASSWD এবং SSLCOMMERZ_IS_LIVE সেট করুন।'
              )}
            </p>
          </div>
        </>
      )}
    </section>
  );
};
