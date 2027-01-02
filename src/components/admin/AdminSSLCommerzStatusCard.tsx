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
  ChevronDown,
} from 'lucide-react';
import { adminApi, paymentApi, SSLCommerzGatewayStatusResponse } from '../../services/api';
import { useTailor } from '../../context/TailorContext';
import { toast } from 'sonner';

export const AdminSSLCommerzStatusCard: React.FC = () => {
  const { t, shopSettings, updateShopSettingsState, refreshCatalog } = useTailor();
  const [status, setStatus] = useState<SSLCommerzGatewayStatusResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [probing, setProbing] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [showAllCallbacks, setShowAllCallbacks] = useState(false);
  const [expanded, setExpanded] = useState(false);

  const [manualBkashNumber, setManualBkashNumber] = useState(String((shopSettings as any)?.manualBkashNumber || ''));
  const [manualNagadNumber, setManualNagadNumber] = useState(String((shopSettings as any)?.manualNagadNumber || ''));
  const [manualBkashAccountType, setManualBkashAccountType] = useState(String((shopSettings as any)?.manualBkashAccountType || 'Personal'));
  const [manualNagadAccountType, setManualNagadAccountType] = useState(String((shopSettings as any)?.manualNagadAccountType || 'Personal'));
  const [savingManualMfs, setSavingManualMfs] = useState(false);

  useEffect(() => {
    setManualBkashNumber(String((shopSettings as any)?.manualBkashNumber || ''));
    setManualNagadNumber(String((shopSettings as any)?.manualNagadNumber || ''));
    setManualBkashAccountType(String((shopSettings as any)?.manualBkashAccountType || 'Personal'));
    setManualNagadAccountType(String((shopSettings as any)?.manualNagadAccountType || 'Personal'));
  }, [shopSettings]);

  const handleSaveManualMfs = async (e: React.FormEvent) => {
    e.preventDefault();
    if (savingManualMfs) return;
    setSavingManualMfs(true);
    try {
      const res = await adminApi.updateSettings({
        manualBkashNumber: manualBkashNumber.trim(),
        manualNagadNumber: manualNagadNumber.trim(),
        manualBkashAccountType: manualBkashAccountType.trim() || 'Personal',
        manualNagadAccountType: manualNagadAccountType.trim() || 'Personal',
      });
      if (res?.settings) {
        updateShopSettingsState(res.settings);
      }
      await refreshCatalog();
      toast.success(
        t(
          'Manual bKash/Nagad advance settings saved.',
          'ম্যানুয়াল বিকাশ/নগদ অগ্রিম সেটিংস সংরক্ষিত হয়েছে।'
        )
      );
    } catch (err: any) {
      toast.error(err?.message || t('Failed to save manual advance numbers.', 'নম্বর সংরক্ষণ করা যায়নি।'));
    } finally {
      setSavingManualMfs(false);
    }
  };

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
    <section className="bg-[#FCFBF8] rounded-2xl border border-[#DCE0E6] overflow-hidden">
      {/* Compact 1-Line Collapsible Summary Header */}
      <button
        type="button"
        onClick={() => setExpanded((prev) => !prev)}
        aria-expanded={expanded}
        className="w-full min-h-[56px] px-4 sm:px-5 py-3.5 text-left flex items-center justify-between gap-3 hover:bg-[#F6F4EF]/70 transition-colors cursor-pointer"
      >
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-[#1E293B] shrink-0" />
            <h2 className="text-sm font-bold text-[#0F172A] truncate">
              {t('SSLCommerz Payment Gateway (Technical)', 'SSLCommerz পেমেন্ট গেটওয়ে (টেকনিক্যাল)')}
            </h2>
          </div>
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 mt-1 text-xs text-[#475569]">
            {loading ? (
              <span>{t('Checking status...', 'স্ট্যাটাস যাচাই হচ্ছে...')}</span>
            ) : !status ? (
              <span>{t('Admin / Manager access only', 'শুধুমাত্র অ্যাডমিন বা ম্যানেজারের জন্য')}</span>
            ) : (
              <>
                <span className={`font-semibold ${modeAccentClass}`}>{modeLabel}</span>
                <span className="text-[#94A3B8]" aria-hidden="true">·</span>
                <span className="font-mono tabular-nums text-[#334155]">
                  {status.storeIdMasked}
                </span>
                <span className="text-[#94A3B8]" aria-hidden="true">·</span>
                <span className="font-mono tabular-nums font-semibold text-[#0F172A]">
                  {status.currency}
                </span>
              </>
            )}
          </div>
        </div>

        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#334155] whitespace-nowrap shrink-0">
          <span className="hidden sm:inline">
            {expanded
              ? t('Hide Details', 'সংক্ষিপ্ত করুন')
              : t('Setup & URLs', 'বিস্তারিত দেখুন')}
          </span>
          <ChevronDown
            className={`w-4 h-4 text-[#475569] transition-transform duration-200 ${
              expanded ? 'rotate-180' : ''
            }`}
          />
        </span>
      </button>

      {expanded && (
        <div className="px-4 sm:px-5 pb-5 pt-4 border-t border-[#DCE0E6] space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <p className="text-xs text-[#475569] leading-relaxed">
              {t(
                'Read-only gateway status and callback URLs for your Official Sandbox or Live SSLCommerz merchant account.',
                'অফিশিয়াল স্যান্ডবক্স বা লাইভ SSLCommerz মার্চেন্ট অ্যাকাউন্টের বর্তমান অবস্থা ও কলব্যাক ইউআরএল।'
              )}
            </p>

            <button
              type="button"
              disabled={loading || probing}
              onClick={() => loadStatus(true)}
              className="min-h-[44px] px-4 py-2 rounded-xl bg-[#F6F4EF] hover:bg-[#EFECE6] border border-[#C5CBD4] text-[#0F172A] text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 transition-colors shrink-0 whitespace-nowrap"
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

                {/* Quiet dot-separated readiness line */}
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 pt-2 border-t border-[#DCE0E6] text-xs">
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
                    <p className="text-xs font-bold text-[#475569]">
                      {t('IPN Webhook URL (Register in SSLCommerz Portal)', 'IPN ওয়েবহুক ইউআরএল (SSLCommerz পোর্টালে যুক্ত করুন)')}
                    </p>
                    <p className="font-mono text-xs text-[#0F172A] break-all mt-1">
                      {status.callbackUrls.ipn}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleCopy('ipn', status.callbackUrls.ipn)}
                    className="min-h-[44px] px-3.5 py-2 rounded-xl bg-[#F6F4EF] hover:bg-[#EFECE6] border border-[#C5CBD4] text-[#0F172A] text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer shrink-0 transition-colors whitespace-nowrap"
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

                <div className="px-3.5 py-2 bg-[#F6F4EF]/60 flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[#475569]">
                    {t('Return Callback URLs (Success / Fail / Cancel)', 'রিটার্ন কলব্যাক ইউআরএল (Success / Fail / Cancel)')}
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowAllCallbacks((prev) => !prev)}
                    className="min-h-[44px] px-2 text-xs font-semibold text-[#1E293B] hover:underline cursor-pointer whitespace-nowrap shrink-0"
                  >
                    {showAllCallbacks ? t('Hide', 'লুকান') : t('Show URLs', 'ইউআরএল দেখুন')}
                  </button>
                </div>

                {showAllCallbacks && (
                  <div className="p-3.5 space-y-3 bg-[#FCFBF8]">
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
                          <span className="text-xs font-semibold text-[#475569] block">
                            {t(item.labelEn, item.labelBn)}
                          </span>
                          <span className="font-mono text-xs text-[#0F172A] break-all">
                            {item.url}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleCopy(item.key, item.url)}
                          className="min-h-[44px] px-3.5 py-2 rounded-xl bg-[#F6F4EF] hover:bg-[#EFECE6] border border-[#DCE0E6] text-[#334155] text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer shrink-0 whitespace-nowrap"
                        >
                          {copiedKey === item.key ? (
                            <Check className="w-3.5 h-3.5 text-emerald-700" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                          <span>{copiedKey === item.key ? t('Copied', 'কপি হয়েছে') : t('Copy', 'কপি')}</span>
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Server-Managed Credentials Note */}
              <div className="flex items-start gap-2 text-xs text-[#475569] leading-relaxed">
                <Lock className="w-3.5 h-3.5 text-[#64748B] shrink-0 mt-0.5" />
                <p>
                  {t(
                    'Credentials stay strictly on the server. Set SSLCOMMERZ_STORE_ID, SSLCOMMERZ_STORE_PASSWD, and SSLCOMMERZ_IS_LIVE (false for Official Sandbox, true for Live) in your server environment variables.',
                    'নিরাপত্তার জন্য স্টোর আইডি ও পাসওয়ার্ড সার্ভারেই সংরক্ষিত থাকে। অফিশিয়াল স্যান্ডবক্স বা লাইভ চালু করতে সার্ভার এনভায়রনমেন্টে SSLCOMMERZ_STORE_ID, SSLCOMMERZ_STORE_PASSWD এবং SSLCOMMERZ_IS_LIVE সেট করুন।'
                  )}
                </p>
              </div>

              {/* Manual bKash / Nagad Advance Numbers (Hidden on checkout until configured) */}
              <form
                onSubmit={handleSaveManualMfs}
                className="pt-4 mt-4 border-t border-[#DCE0E6] space-y-3"
              >
                <div>
                  <h3 className="text-xs font-bold text-[#0F172A]">
                    {t('Manual bKash / Nagad Advance Numbers (Optional)', 'ম্যানুয়াল বিকাশ / নগদ অগ্রিম নম্বর (ঐচ্ছিক)')}
                  </h3>
                  <p className="text-xs text-[#475569] mt-0.5">
                    {t(
                      'Leave blank to hide manual TrxID submission on checkout. When filled, customers can send advance directly and enter their TrxID for Admin verification in Payments.',
                      'ফাঁকা রাখলে চেকআউটে ম্যানুয়াল TrxID অপশন লুকানো থাকবে। নম্বর যোগ করলে গ্রাহকরা সরাসরি অগ্রিম পাঠিয়ে TrxID জমা দিতে পারবেন এবং অ্যাডমিন পেমেন্টস ট্যাবে যাচাই করতে পারবেন।'
                    )}
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <label className="block text-xs font-semibold text-[#334155]">
                      {t('Official bKash Number', 'অফিসিয়াল বিকাশ নম্বর')}
                    </label>
                    <div className="flex gap-2">
                      <input
                        type="tel"
                        value={manualBkashNumber}
                        onChange={(e) => setManualBkashNumber(e.target.value)}
                        placeholder="01XXXXXXXXX"
                        className="flex-1 min-h-[40px] px-3 rounded-xl border border-[#CBD5E1] bg-white text-xs font-mono"
                      />
                      <select
                        value={manualBkashAccountType}
                        onChange={(e) => setManualBkashAccountType(e.target.value)}
                        className="min-h-[40px] px-2.5 rounded-xl border border-[#CBD5E1] bg-white text-xs font-semibold"
                      >
                        <option value="Personal">Personal</option>
                        <option value="Merchant">Merchant</option>
                        <option value="Agent">Agent</option>
                      </select>
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <label className="block text-xs font-semibold text-[#334155]">
                      {t('Official Nagad Number', 'অফিসিয়াল নগদ নম্বর')}
                    </label>
                    <div className="flex gap-2">
                      <input
                        type="tel"
                        value={manualNagadNumber}
                        onChange={(e) => setManualNagadNumber(e.target.value)}
                        placeholder="01XXXXXXXXX"
                        className="flex-1 min-h-[40px] px-3 rounded-xl border border-[#CBD5E1] bg-white text-xs font-mono"
                      />
                      <select
                        value={manualNagadAccountType}
                        onChange={(e) => setManualNagadAccountType(e.target.value)}
                        className="min-h-[40px] px-2.5 rounded-xl border border-[#CBD5E1] bg-white text-xs font-semibold"
                      >
                        <option value="Personal">Personal</option>
                        <option value="Merchant">Merchant</option>
                        <option value="Agent">Agent</option>
                      </select>
                    </div>
                  </div>
                </div>

                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={savingManualMfs}
                    className="min-h-[40px] px-4 py-2 rounded-xl bg-[#1E293B] hover:bg-[#0F172A] text-white text-xs font-semibold cursor-pointer disabled:opacity-55"
                  >
                    {savingManualMfs
                      ? t('Saving...', 'সংরক্ষণ হচ্ছে...')
                      : t('Save Manual Advance Numbers', 'ম্যানুয়াল অগ্রিম নম্বর সংরক্ষণ করুন')}
                  </button>
                </div>
              </form>
            </>
          )}
        </div>
      )}
    </section>
  );
};
