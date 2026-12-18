import React from 'react';
import { ShieldCheck, Percent, CreditCard, Scissors, Info } from 'lucide-react';
import { toBengaliNumerals } from '../../utils/currency';
import {
  MIN_SHOP_FABRIC_ADVANCE_PERCENT,
  MAX_SHOP_FABRIC_ADVANCE_PERCENT,
  SHOP_FABRIC_ADVANCE_PRESETS,
  resolveShopFabricAdvanceConfig,
  sanitizeShopFabricAdvancePercent,
} from '../../utils/shopFabricAdvance';

interface AdminShopFabricAdvanceCardProps {
  enabled?: boolean;
  percent?: number;
  canEdit: boolean;
  isBn: boolean;
  t: (en: string, bn: string) => string;
  onChange: (next: { shopFabricAdvanceEnabled: boolean; shopFabricAdvancePercent: number }) => void;
}

export const AdminShopFabricAdvanceCard: React.FC<AdminShopFabricAdvanceCardProps> = ({
  enabled,
  percent,
  canEdit,
  isBn,
  t,
  onChange,
}) => {
  const fmtNum = (val: number | string) => (isBn ? toBengaliNumerals(val) : String(val));
  const resolved = resolveShopFabricAdvanceConfig({
    shopFabricAdvanceEnabled: enabled,
    shopFabricAdvancePercent: percent,
  });

  const sampleOrderTotal = 2000;
  const sampleAdvance = Math.round((sampleOrderTotal * resolved.percent) / 100);
  const sampleCodRemaining = Math.max(0, sampleOrderTotal - sampleAdvance);

  const handleToggle = () => {
    if (!canEdit) return;
    onChange({
      shopFabricAdvanceEnabled: !resolved.enabled,
      shopFabricAdvancePercent: resolved.percent,
    });
  };

  const handlePercentChange = (nextRaw: number | string) => {
    if (!canEdit) return;
    const nextPercent = sanitizeShopFabricAdvancePercent(nextRaw);
    onChange({
      shopFabricAdvanceEnabled: resolved.enabled,
      shopFabricAdvancePercent: nextPercent,
    });
  };

  return (
    <div className="bg-[#FCFBF8] rounded-2xl border border-[#DCE0E6] p-4 sm:p-5 space-y-4">
      {/* Header Row with Master Toggle */}
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
        <div className="space-y-1">
          <h3 className="text-sm sm:text-base font-bold text-[#0F172A] flex items-center gap-2">
            <Scissors className="w-4 h-4 text-[#1E293B]" />
            <span>
              {t(
                'Shop-Fabric Tailoring Advance Payment Rule',
                'দোকানের ফেব্রিক দিয়ে সেলাইয়ে অগ্রিম পেমেন্ট নিয়ম'
              )}
            </span>
          </h3>
          <p className="text-xs text-[#475569] leading-relaxed">
            {t(
              'Require an upfront online advance payment before cutting shop-supplied fabric so you are protected if a customer refuses delivery. Own-fabric tailoring and pure ready-made orders remain unaffected.',
              'দোকানের কাপড় কেটে সেলাই করার আগে কাস্টমারের কাছ থেকে নির্দিষ্ট শতাংশ অগ্রিম অনলাইন পেমেন্ট নিশ্চিত করুন—যাতে ডেলিভারি রিফিউজ হলেও কাপড়ের পুরো ক্ষতি না হয়। নিজস্ব কাপড় ও সাধারণ রেডিমেড অর্ডার এতে প্রভাবিত হবে না।'
            )}
          </p>
        </div>

        {/* Master Toggle Switch */}
        <button
          type="button"
          role="switch"
          aria-checked={resolved.enabled}
          disabled={!canEdit}
          onClick={handleToggle}
          className={`shrink-0 inline-flex items-center gap-2.5 px-3.5 py-2 rounded-xl border text-xs font-bold transition-colors disabled:opacity-60 ${
            resolved.enabled
              ? 'bg-[#0F172A] text-white border-[#0F172A]'
              : 'bg-[#F6F4EF] text-[#334155] border-[#C5CBD4] hover:border-[#94A3B8]'
          }`}
        >
          <span
            className={`w-8 h-4.5 rounded-full relative transition-colors inline-flex items-center ${
              resolved.enabled ? 'bg-emerald-500' : 'bg-[#CBD5E1]'
            }`}
          >
            <span
              className={`w-3.5 h-3.5 rounded-full bg-white shadow-sm transform transition-transform ${
                resolved.enabled ? 'translate-x-4' : 'translate-x-0.5'
              }`}
            />
          </span>
          <span>
            {resolved.enabled
              ? t('Advance Required (ON)', 'অগ্রিম চালু আছে (ON)')
              : t('Disabled (OFF)', 'বন্ধ আছে (OFF)')}
          </span>
        </button>
      </div>

      {/* Controls when Enabled */}
      {resolved.enabled ? (
        <div className="space-y-4 pt-1">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
            {/* Percentage Selector */}
            <div className="lg:col-span-7 bg-[#F6F4EF] rounded-xl border border-[#DCE0E6] p-4 space-y-3.5">
              <div className="flex items-center justify-between gap-2">
                <label className="text-xs font-bold text-[#0F172A] flex items-center gap-1.5">
                  <Percent className="w-3.5 h-3.5 text-[#334155]" />
                  <span>{t('Advance Payment Percentage', 'অগ্রিম পেমেন্টের শতকরা হার (%)')}</span>
                </label>
                <div className="flex items-center gap-1.5">
                  <input
                    type="number"
                    min={MIN_SHOP_FABRIC_ADVANCE_PERCENT}
                    max={MAX_SHOP_FABRIC_ADVANCE_PERCENT}
                    step={5}
                    disabled={!canEdit}
                    value={resolved.percent}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      if (Number.isFinite(val)) {
                        handlePercentChange(val);
                      }
                    }}
                    className="w-20 min-h-[38px] px-2.5 py-1.5 text-right bg-white border border-[#C5CBD4] rounded-lg text-sm font-bold text-[#0F172A] font-mono tabular-nums focus:outline-none focus:border-[#0F172A] disabled:opacity-60"
                  />
                  <span className="text-xs font-bold text-[#334155]">%</span>
                </div>
              </div>

              {/* Range Slider */}
              <div className="space-y-1.5">
                <input
                  type="range"
                  min={MIN_SHOP_FABRIC_ADVANCE_PERCENT}
                  max={MAX_SHOP_FABRIC_ADVANCE_PERCENT}
                  step={5}
                  disabled={!canEdit}
                  value={resolved.percent}
                  onChange={(e) => handlePercentChange(Number(e.target.value))}
                  className="w-full accent-[#0F172A] cursor-pointer disabled:opacity-60"
                />
                <div className="flex items-center justify-between text-[11px] text-[#64748B] font-mono tabular-nums">
                  <span>{fmtNum(MIN_SHOP_FABRIC_ADVANCE_PERCENT)}%</span>
                  <span>{fmtNum(50)}%</span>
                  <span>{fmtNum(MAX_SHOP_FABRIC_ADVANCE_PERCENT)}%</span>
                </div>
              </div>

              {/* Quick Presets */}
              <div className="flex flex-wrap items-center gap-2 pt-0.5">
                <span className="text-[11px] font-semibold text-[#475569]">
                  {t('Quick Presets:', 'দ্রুত নির্বাচন:')}
                </span>
                {SHOP_FABRIC_ADVANCE_PRESETS.map((preset) => {
                  const isActive = resolved.percent === preset;
                  return (
                    <button
                      key={preset}
                      type="button"
                      disabled={!canEdit}
                      onClick={() => handlePercentChange(preset)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-bold font-mono tabular-nums border transition-colors disabled:opacity-60 ${
                        isActive
                          ? 'bg-[#0F172A] text-white border-[#0F172A]'
                          : 'bg-white text-[#1E293B] border-[#C5CBD4] hover:border-[#0F172A]'
                      }`}
                    >
                      {fmtNum(preset)}%
                      {preset === 100 ? ` (${t('Full', 'সম্পূর্ণ')})` : ''}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Live Calculation Preview */}
            <div className="lg:col-span-5 bg-white rounded-xl border border-[#DCE0E6] p-4 flex flex-col justify-between space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-[#0F172A] flex items-center gap-1.5">
                  <CreditCard className="w-3.5 h-3.5 text-emerald-700" />
                  <span>{t('Live Checkout Preview', 'লাইভ চেকআউট হিসাব')}</span>
                </span>
                <span className="text-[11px] font-semibold text-[#475569] font-mono tabular-nums">
                  {t('Sample:', 'নমুনা:')} ৳{fmtNum(sampleOrderTotal)}
                </span>
              </div>

              <div className="space-y-2 text-xs">
                <div className="flex items-center justify-between py-1.5 border-b border-[#EEF0F3]">
                  <span className="text-[#475569]">
                    {t('Online Advance Now', 'এখন অনলাইনে অগ্রিম')} ({fmtNum(resolved.percent)}%)
                  </span>
                  <span className="font-bold text-emerald-800 font-mono tabular-nums">
                    ৳{fmtNum(sampleAdvance)}
                  </span>
                </div>
                <div className="flex items-center justify-between py-1.5 border-b border-[#EEF0F3]">
                  <span className="text-[#475569]">
                    {t('Remaining Cash on Delivery', 'ডেলিভারির সময় বাকি (COD)')}
                  </span>
                  <span className="font-bold text-[#0F172A] font-mono tabular-nums">
                    ৳{fmtNum(sampleCodRemaining)}
                  </span>
                </div>
              </div>

              <p className="text-[11px] text-[#475569] leading-relaxed">
                {resolved.percent >= 100
                  ? t(
                      'At 100%, Shop-Fabric tailoring orders require full online payment before cutting.',
                      '১০০% নির্ধারণ করলে দোকানের ফেব্রিক অর্ডারে সম্পূর্ণ বিল অনলাইনে পরিশোধ করতে হবে।'
                    )
                  : t(
                      'Customers can pay the advance online + remaining COD (in COD-enabled districts), or pay 100% online. In mixed carts, advance applies to Shop-Fabric tailored items while ready-made items stay COD.',
                      'কাস্টমার অনলাইনে অগ্রিম + ডেলিভারিতে বাকি COD (সচল জেলায়) অথবা ১০০% অনলাইন পেমেন্ট বেছে নিতে পারবেন। মিক্সড কার্টে অগ্রিম শুধু শপ-ফেব্রিক সেলাই আইটেমে প্রযোজ্য হবে, রেডিমেড আইটেম COD থাকবে।'
                    )}
              </p>
            </div>
          </div>

          <div className="flex items-start gap-2 rounded-xl bg-[#F6F4EF] border border-[#DCE0E6] px-3.5 py-2.5 text-[11px] text-[#334155]">
            <Info className="w-3.5 h-3.5 text-[#1E293B] shrink-0 mt-0.5" />
            <p className="leading-relaxed">
              {t(
                'Works with District COD Control below: if a customer selects a district where Cash on Delivery is disabled, the remaining COD split is automatically turned off and 100% online payment is required.',
                'নিচের জেলা-ভিত্তিক COD নিয়মের সাথে সমন্বিত: কাস্টমারের জেলায় COD বন্ধ থাকলে বাকি টাকা COD অপশন স্বয়ংক্রিয়ভাবে বন্ধ হয়ে ১০০% অনলাইন পেমেন্ট বাধ্যতামূলক হবে।'
              )}
            </p>
          </div>
        </div>
      ) : (
        <div className="flex items-center gap-2.5 rounded-xl bg-[#F6F4EF] border border-[#DCE0E6] px-3.5 py-3 text-xs text-[#475569]">
          <ShieldCheck className="w-4 h-4 text-[#64748B] shrink-0" />
          <span>
            {t(
              'Advance payment rule is currently OFF. Shop-Fabric tailoring orders can use full Cash on Delivery in any COD-enabled district.',
              'অগ্রিম পেমেন্ট নিয়ম বর্তমানে বন্ধ রয়েছে। COD সচল জেলাগুলোতে দোকানের ফেব্রিক সেলাই অর্ডারেও সম্পূর্ণ ক্যাশ অন ডেলিভারি নেওয়া যাবে।'
            )}
          </span>
        </div>
      )}
    </div>
  );
};
