import React, { useEffect, useState } from 'react';
import {
  ShieldCheck,
  Percent,
  CreditCard,
  Scissors,
  Shirt,
  Watch,
  Truck,
  Banknote,
  Info,
} from 'lucide-react';
import { toBengaliNumerals } from '../../utils/currency';
import {
  ADVANCE_FIXED_PRESETS,
  ADVANCE_RULE_DIVISIONS,
  AdvancePaymentMode,
  AdvancePaymentRulesConfig,
  AdvanceRuleDivision,
  DivisionAdvanceRule,
  MAX_ADVANCE_FIXED_AMOUNT,
  MAX_SHOP_FABRIC_ADVANCE_PERCENT,
  MIN_ADVANCE_FIXED_AMOUNT,
  MIN_SHOP_FABRIC_ADVANCE_PERCENT,
  SHOP_FABRIC_ADVANCE_PRESETS,
  resolveAdvancePaymentRules,
  sanitizeAdvanceFixedAmount,
  sanitizeShopFabricAdvancePercent,
} from '../../utils/shopFabricAdvance';
import { resolveEffectiveDeliveryConfig } from '../../config/deliveryFees';

interface AdminShopFabricAdvanceCardProps {
  enabled?: boolean;
  percent?: number;
  advancePaymentRules?: Partial<Record<AdvanceRuleDivision, Partial<DivisionAdvanceRule>>> | null;
  deliveryFees?: {
    localPickupFee?: number;
    chattogramCityDeliveryFee?: number;
    dhakaDeliveryFee?: number;
    nationwideCourierFee?: number;
    freeDeliveryAbove?: number | null;
    freePickupMinAmount?: number;
  };
  canEdit: boolean;
  isBn: boolean;
  t: (en: string, bn: string) => string;
  onChange: (next: {
    shopFabricAdvanceEnabled: boolean;
    shopFabricAdvancePercent: number;
    advancePaymentRules: AdvancePaymentRulesConfig;
  }) => void;
}

type PreviewDeliveryScenario = 'ctg' | 'nationwide' | 'free';

export const AdminShopFabricAdvanceCard: React.FC<AdminShopFabricAdvanceCardProps> = ({
  enabled,
  percent,
  advancePaymentRules,
  deliveryFees,
  canEdit,
  isBn,
  t,
  onChange,
}) => {
  const [activeDivision, setActiveDivision] = useState<AdvanceRuleDivision>('shopFabric');
  const [previewScenario, setPreviewScenario] = useState<PreviewDeliveryScenario>('nationwide');

  const fmtNum = (val: number | string) => (isBn ? toBengaliNumerals(val) : String(val));
  const fmtMoney = (val: number) => `৳${fmtNum(Math.max(0, Math.round(val)).toLocaleString('en-US'))}`;

  const rules = resolveAdvancePaymentRules({
    shopFabricAdvanceEnabled: enabled,
    shopFabricAdvancePercent: percent,
    advancePaymentRules,
  });

  const activeRule = rules[activeDivision];

  const [percentDraft, setPercentDraft] = useState<string>(String(activeRule.percent));
  const [fixedDraft, setFixedDraft] = useState<string>(String(activeRule.fixedAmount));
  const [editingField, setEditingField] = useState<'percent' | 'fixed' | null>(null);

  useEffect(() => {
    setEditingField(null);
    setPercentDraft(String(activeRule.percent));
    setFixedDraft(String(activeRule.fixedAmount));
  }, [activeDivision]);

  useEffect(() => {
    if (editingField !== 'percent') {
      setPercentDraft(String(activeRule.percent));
    }
  }, [activeRule.percent, editingField]);

  useEffect(() => {
    if (editingField !== 'fixed') {
      setFixedDraft(String(activeRule.fixedAmount));
    }
  }, [activeRule.fixedAmount, editingField]);

  const effectiveDelivery = resolveEffectiveDeliveryConfig(deliveryFees);
  const localFee = effectiveDelivery.tailoringPickupFee;
  const ctgFee = effectiveDelivery.chattogramLocalFee;
  const dhakaFee = effectiveDelivery.dhakaFee;
  const nationwideFee = effectiveDelivery.outsideDhakaChattogramFee;
  const freeThreshold = effectiveDelivery.freeDeliveryAbove;

  const emitRulesUpdate = (nextRules: AdvancePaymentRulesConfig) => {
    if (!canEdit) return;
    onChange({
      shopFabricAdvanceEnabled: nextRules.shopFabric.enabled,
      shopFabricAdvancePercent: nextRules.shopFabric.percent,
      advancePaymentRules: nextRules,
    });
  };

  const updateActiveRule = (patch: Partial<DivisionAdvanceRule>) => {
    emitRulesUpdate({
      ...rules,
      [activeDivision]: {
        ...activeRule,
        ...patch,
      },
    });
  };

  const handlePercentDraftChange = (raw: string) => {
    if (!canEdit) return;
    if (raw === '') {
      setPercentDraft('');
      return;
    }
    if (!/^\d+$/.test(raw)) return;
    const parsed = Number(raw);
    if (!Number.isFinite(parsed)) return;
    const clamped = sanitizeShopFabricAdvancePercent(parsed);
    setPercentDraft(parsed > MAX_SHOP_FABRIC_ADVANCE_PERCENT ? String(clamped) : raw);
    updateActiveRule({ percent: clamped });
  };

  const commitPercentDraft = () => {
    setEditingField(null);
    const trimmed = percentDraft.trim();
    const nextVal = trimmed === '' ? 0 : sanitizeShopFabricAdvancePercent(Number(trimmed));
    setPercentDraft(String(nextVal));
    if (nextVal !== activeRule.percent) {
      updateActiveRule({ percent: nextVal });
    }
  };

  const handleFixedDraftChange = (raw: string) => {
    if (!canEdit) return;
    if (raw === '') {
      setFixedDraft('');
      return;
    }
    if (!/^\d+$/.test(raw)) return;
    const parsed = Number(raw);
    if (!Number.isFinite(parsed)) return;
    const clamped = sanitizeAdvanceFixedAmount(parsed, 0);
    setFixedDraft(parsed > MAX_ADVANCE_FIXED_AMOUNT ? String(clamped) : raw);
    updateActiveRule({ fixedAmount: clamped });
  };

  const commitFixedDraft = () => {
    setEditingField(null);
    const trimmed = fixedDraft.trim();
    const nextVal = trimmed === '' ? 0 : sanitizeAdvanceFixedAmount(Number(trimmed), 0);
    setFixedDraft(String(nextVal));
    if (nextVal !== activeRule.fixedAmount) {
      updateActiveRule({ fixedAmount: nextVal });
    }
  };

  const divisionMeta: Record<
    AdvanceRuleDivision,
    {
      shortEn: string;
      shortBn: string;
      titleEn: string;
      titleBn: string;
      descEn: string;
      descBn: string;
      icon: React.ReactNode;
    }
  > = {
    shopFabric: {
      shortEn: 'Shop-Fabric',
      shortBn: 'শপ-ফেব্রিক',
      titleEn: 'Shop-Fabric Tailoring',
      titleBn: 'দোকানের ফেব্রিক দিয়ে সেলাই',
      descEn:
        'Protects cut shop-supplied fabric before stitching starts. Customer own-fabric tailoring stays exempt.',
      descBn:
        'দোকানের কাপড় কেটে সেলাই শুরুর আগে অগ্রিম পেমেন্ট নিশ্চিত করুন। গ্রাহকের নিজস্ব কাপড়ের সেলাই এর বাইরে থাকবে।',
      icon: <Scissors className="w-4 h-4 text-[#1E293B] shrink-0" />,
    },
    clothes: {
      shortEn: 'Clothes',
      shortBn: 'পোশাক',
      titleEn: 'Ready-Made Clothes',
      titleBn: 'রেডিমেড পোশাক',
      descEn:
        'Applies to ready-made garments (Panjabi, Shirt, Sharee, Salwar Kameez, etc.) to reduce fake or refused COD parcels.',
      descBn:
        'রেডিমেড পোশাকের অর্ডারে (পাঞ্জাবি, শার্ট, শাড়ি, সালোয়ার কামিজ ইত্যাদি) ভুয়া বা রিফিউজড COD অর্ডার কমাতে অগ্রিম নিয়ম চালু করুন।',
      icon: <Shirt className="w-4 h-4 text-[#1E293B] shrink-0" />,
    },
    accessories: {
      shortEn: 'Others',
      shortBn: 'অন্যান্য',
      titleEn: 'Others',
      titleBn: 'অন্যান্য',
      descEn:
        'Applies to belts, wallets, caps, attar, cufflinks, and other curated items.',
      descBn:
        'বেল্ট, ওয়ালেট, টুপি, আতর, কাফলিংকসহ সকল অন্যান্য আইটেমের জন্য আলাদা অগ্রিম নিয়ম নির্ধারণ করুন।',
      icon: <Watch className="w-4 h-4 text-[#1E293B] shrink-0" />,
    },
  };

  const isRuleEffectivelyZero = (rule: DivisionAdvanceRule) =>
    rule.enabled &&
    ((rule.mode === 'fixed' && rule.fixedAmount === 0) ||
      (rule.mode === 'percentage' && rule.percent === 0));

  const getRuleCompactStatus = (rule: DivisionAdvanceRule) => {
    if (!rule.enabled) return t('OFF', 'বন্ধ');
    if (rule.mode === 'delivery_charge') return t('Delivery Fee', 'ডেলিভারি চার্জ');
    if (rule.mode === 'fixed') {
      return rule.fixedAmount === 0
        ? t('৳0 · No advance', '৳০ · অগ্রিম নেই')
        : fmtMoney(rule.fixedAmount);
    }
    return rule.percent === 0
      ? t('0% · No advance', '০% · অগ্রিম নেই')
      : `${fmtNum(rule.percent)}%`;
  };

  const activeCount = ADVANCE_RULE_DIVISIONS.filter(
    (d) => rules[d].enabled && !isRuleEffectivelyZero(rules[d])
  ).length;

  // Live preview sample calculations
  const sampleItemSubtotal = activeDivision === 'accessories' ? 800 : 2000;
  const sampleDeliveryFee =
    previewScenario === 'free' ? 0 : previewScenario === 'ctg' ? ctgFee : nationwideFee;
  const sampleGrandTotal = sampleItemSubtotal + sampleDeliveryFee;

  let previewAdvance = 0;
  if (activeRule.enabled) {
    if (activeRule.mode === 'delivery_charge') {
      previewAdvance = Math.min(sampleGrandTotal, sampleDeliveryFee);
    } else if (activeRule.mode === 'fixed') {
      previewAdvance = Math.min(sampleGrandTotal, activeRule.fixedAmount);
    } else {
      previewAdvance = Math.min(
        sampleGrandTotal,
        Math.round((sampleGrandTotal * activeRule.percent) / 100)
      );
    }
  }
  const previewCodRemaining = Math.max(0, sampleGrandTotal - previewAdvance);

  const meta = divisionMeta[activeDivision];

  return (
    <div className="bg-[#FCFBF8] rounded-2xl border border-[#DCE0E6] p-4 sm:p-5 space-y-4">
      {/* Top Section Header */}
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
        <div className="space-y-1 min-w-0">
          <h3 className="text-sm sm:text-base font-bold text-[#0F172A] flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-[#1E293B] shrink-0" />
            <span>{t('Advance Payment Rules', 'অগ্রিম পেমেন্ট নিয়মাবলি')}</span>
          </h3>
          <p className="text-xs text-[#475569] leading-relaxed">
            {t(
              'Configure separate upfront online advance rules for Shop-Fabric Tailoring, Ready-Made Clothes, and Others using Delivery Charge, Percentage, or Fixed Amount.',
              'শপ-ফেব্রিক সেলাই, রেডিমেড পোশাক ও অন্যান্য পণ্যের জন্য আলাদাভাবে ডেলিভারি চার্জ, শতকরা (%) অথবা নির্দিষ্ট টাকা (৳) অগ্রিম পেমেন্ট নিয়ম সেট করুন।'
            )}
          </p>
        </div>
        <div className="text-xs font-semibold text-[#475569] font-mono tabular-nums shrink-0 whitespace-nowrap">
          {fmtNum(activeCount)}/{fmtNum(3)} {t('active', 'চালু')}
        </div>
      </div>

      {/* Mobile-First 3-Division Segmented Switcher */}
      <div
        role="tablist"
        aria-label={t('Product divisions', 'পণ্যের বিভাগ')}
        className="grid grid-cols-3 gap-1.5 p-1 bg-[#F6F4EF] rounded-xl border border-[#DCE0E6]"
      >
        {ADVANCE_RULE_DIVISIONS.map((divKey) => {
          const isSelected = activeDivision === divKey;
          const divRule = rules[divKey];
          const divInfo = divisionMeta[divKey];
          return (
            <button
              key={divKey}
              type="button"
              role="tab"
              aria-selected={isSelected}
              onClick={() => setActiveDivision(divKey)}
              className={`min-h-[52px] px-2 sm:px-3 py-2 rounded-lg text-left transition-colors cursor-pointer flex flex-col justify-center ${
                isSelected
                  ? 'bg-white text-[#0F172A] shadow-xs border border-[#C5CBD4]'
                  : 'text-[#475569] hover:text-[#0F172A] border border-transparent'
              }`}
            >
              <span className="text-xs font-bold truncate leading-tight">
                {t(divInfo.shortEn, divInfo.shortBn)}
              </span>
              <span
                className={`text-[11px] font-mono tabular-nums truncate mt-0.5 leading-tight ${
                  divRule.enabled && !isRuleEffectivelyZero(divRule)
                    ? 'text-emerald-700 font-semibold'
                    : 'text-[#64748B]'
                }`}
              >
                {getRuleCompactStatus(divRule)}
              </span>
            </button>
          );
        })}
      </div>

      {/* Selected Division Controls */}
      <div className="pt-3 border-t border-[#E5E7EB] space-y-4">
        {/* Division Title + Master Toggle */}
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
          <div className="space-y-1 min-w-0">
            <h4 className="text-sm font-bold text-[#0F172A] flex items-center gap-2">
              {meta.icon}
              <span>{t(meta.titleEn, meta.titleBn)}</span>
            </h4>
            <p className="text-xs text-[#475569] leading-relaxed">
              {t(meta.descEn, meta.descBn)}
            </p>
          </div>

          <button
            type="button"
            role="switch"
            aria-checked={activeRule.enabled}
            disabled={!canEdit}
            onClick={() => updateActiveRule({ enabled: !activeRule.enabled })}
            className={`shrink-0 min-h-[44px] inline-flex items-center justify-center gap-2.5 px-3.5 py-2 rounded-xl border text-xs font-bold transition-colors cursor-pointer disabled:opacity-60 whitespace-nowrap ${
              activeRule.enabled
                ? 'bg-[#0F172A] text-white border-[#0F172A]'
                : 'bg-[#F6F4EF] text-[#334155] border-[#C5CBD4] hover:border-[#94A3B8]'
            }`}
          >
            <span
              className={`w-8 h-4.5 rounded-full relative transition-colors inline-flex items-center shrink-0 ${
                activeRule.enabled ? 'bg-emerald-500' : 'bg-[#CBD5E1]'
              }`}
            >
              <span
                className={`w-3.5 h-3.5 rounded-full bg-white shadow-sm transform transition-transform ${
                  activeRule.enabled ? 'translate-x-4' : 'translate-x-0.5'
                }`}
              />
            </span>
            <span>
              {activeRule.enabled
                ? t('Advance ON', 'অগ্রিম চালু')
                : t('Advance OFF', 'অগ্রিম বন্ধ')}
            </span>
          </button>
        </div>

        {activeRule.enabled ? (
          <div className="space-y-4">
            {/* Calculation Mode Selector (Mobile-First 1-col -> sm 3-col) */}
            <div className="space-y-2">
              <span className="text-xs font-bold text-[#0F172A] block">
                {t('Advance Calculation Type', 'অগ্রিম হিসাবের ধরন')}
              </span>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                {(
                  [
                    {
                      id: 'delivery_charge' as AdvancePaymentMode,
                      labelEn: 'Delivery Charge',
                      labelBn: 'ডেলিভারি চার্জ',
                      subEn: 'Match live delivery fee',
                      subBn: 'অর্ডারের ডেলিভারি চার্জ',
                      icon: <Truck className="w-4 h-4 shrink-0" />,
                    },
                    {
                      id: 'percentage' as AdvancePaymentMode,
                      labelEn: 'Percentage (%)',
                      labelBn: 'শতকরা হার (%)',
                      subEn: '0% – 100% of items',
                      subBn: '০% – ১০০% পর্যন্ত',
                      icon: <Percent className="w-4 h-4 shrink-0" />,
                    },
                    {
                      id: 'fixed' as AdvancePaymentMode,
                      labelEn: 'Fixed Amount (৳)',
                      labelBn: 'নির্দিষ্ট টাকা (৳)',
                      subEn: 'Flat advance in BDT',
                      subBn: 'ফিক্সড টাকা অগ্রিম',
                      icon: <Banknote className="w-4 h-4 shrink-0" />,
                    },
                  ] as const
                ).map((modeOpt) => {
                  const isModeActive = activeRule.mode === modeOpt.id;
                  return (
                    <button
                      key={modeOpt.id}
                      type="button"
                      disabled={!canEdit}
                      onClick={() => updateActiveRule({ mode: modeOpt.id })}
                      className={`min-h-[52px] px-3 py-2.5 rounded-xl border text-left transition-colors cursor-pointer disabled:opacity-60 flex items-center gap-2.5 ${
                        isModeActive
                          ? 'bg-[#0F172A] text-white border-[#0F172A]'
                          : 'bg-white text-[#1E293B] border-[#C5CBD4] hover:border-[#0F172A]'
                      }`}
                    >
                      <span className={isModeActive ? 'text-emerald-400' : 'text-[#334155]'}>
                        {modeOpt.icon}
                      </span>
                      <span className="min-w-0">
                        <span className="text-xs font-bold block leading-tight truncate">
                          {t(modeOpt.labelEn, modeOpt.labelBn)}
                        </span>
                        <span
                          className={`text-[11px] block leading-tight truncate mt-0.5 ${
                            isModeActive ? 'text-slate-300' : 'text-[#64748B]'
                          }`}
                        >
                          {t(modeOpt.subEn, modeOpt.subBn)}
                        </span>
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Mode Controls + Live Preview Grid */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch pt-1">
              {/* Left: Mode-specific configuration */}
              <div className="lg:col-span-7 bg-[#F6F4EF] rounded-xl p-4 space-y-3.5">
                {activeRule.mode === 'delivery_charge' && (
                  <div className="space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-[#0F172A] flex items-center gap-1.5">
                        <Truck className="w-3.5 h-3.5 text-[#334155]" />
                        <span>{t('Active Delivery Fee Rates', 'বর্তমান ডেলিভারি চার্জ রেট')}</span>
                      </span>
                      <span className="text-[11px] text-[#475569]">
                        {t('Synced from Delivery Pricing', 'ডেলিভারি রেট থেকে সিঙ্ককৃত')}
                      </span>
                    </div>

                    <div className="divide-y divide-[#DCE0E6] text-xs">
                      <div className="flex items-center justify-between py-2">
                        <span className="text-[#475569]">
                          {t('Chattogram District', 'চট্টগ্রাম জেলা')}
                        </span>
                        <span className="font-bold text-[#0F172A] font-mono tabular-nums">
                          {ctgFee === 0 ? t('FREE (৳0)', 'ফ্রি (৳০)') : fmtMoney(ctgFee)}
                        </span>
                      </div>
                      <div className="flex items-center justify-between py-2">
                        <span className="text-[#475569]">
                          {t('Dhaka', 'ঢাকা')}
                        </span>
                        <span className="font-bold text-[#0F172A] font-mono tabular-nums">
                          {dhakaFee === 0 ? t('FREE (৳0)', 'ফ্রি (৳০)') : fmtMoney(dhakaFee)}
                        </span>
                      </div>
                      <div className="flex items-center justify-between py-2">
                        <span className="text-[#475569]">
                          {t('Outside Dhaka & Chattogram', 'ঢাকা ও চট্টগ্রামের বাইরে')}
                        </span>
                        <span className="font-bold text-[#0F172A] font-mono tabular-nums">
                          {nationwideFee === 0 ? t('FREE (৳0)', 'ফ্রি (৳০)') : fmtMoney(nationwideFee)}
                        </span>
                      </div>
                      <div className="flex items-center justify-between py-2">
                        <span className="text-[#475569]">
                          {t('Tailoring Pickup Fee', 'টেইলারিং কাপড় পিকআপ ফি')}
                        </span>
                        <span className="font-bold text-[#0F172A] font-mono tabular-nums">
                          {localFee === 0 ? t('FREE (৳0)', 'ফ্রি (৳০)') : fmtMoney(localFee)}
                        </span>
                      </div>
                      {freeThreshold !== null && (
                        <div className="flex items-center justify-between py-2">
                          <span className="text-[#475569]">
                            {t('Free Delivery Orders', 'ফ্রি ডেলিভারি অর্ডার')}
                            {` (≥ ${fmtMoney(freeThreshold)})`}
                          </span>
                          <span className="font-bold text-emerald-700 font-mono tabular-nums">
                            {t('৳0 · Full COD', '৳০ · সম্পূর্ণ COD')}
                          </span>
                        </div>
                      )}
                    </div>

                    <p className="text-[11px] text-[#475569] leading-relaxed">
                      {t(
                        'Customer pays the exact delivery fee online as confirmation advance; the rest stays Cash on Delivery. If delivery is FREE (৳0), full Cash on Delivery is automatically allowed.',
                        'অর্ডার নিশ্চিত করতে কাস্টমার শুধুমাত্র নির্ধারিত ডেলিভারি চার্জ অনলাইনে অগ্রিম দেবেন; বাকি টাকা ক্যাশ অন ডেলিভারি থাকবে। ডেলিভারি ফ্রি (৳০) হলে সম্পূর্ণ COD চালু থাকবে।'
                      )}
                    </p>
                  </div>
                )}

                {activeRule.mode === 'percentage' && (
                  <>
                    <div className="flex items-center justify-between gap-2">
                      <label className="text-xs font-bold text-[#0F172A] flex items-center gap-1.5">
                        <Percent className="w-3.5 h-3.5 text-[#334155]" />
                        <span>{t('Advance Percentage', 'অগ্রিম শতকরা হার (%)')}</span>
                      </label>
                      <div className="flex items-center gap-1.5">
                        <input
                          type="number"
                          inputMode="numeric"
                          min={MIN_SHOP_FABRIC_ADVANCE_PERCENT}
                          max={MAX_SHOP_FABRIC_ADVANCE_PERCENT}
                          step={1}
                          disabled={!canEdit}
                          value={percentDraft}
                          onFocus={() => setEditingField('percent')}
                          onChange={(e) => handlePercentDraftChange(e.target.value)}
                          onBlur={commitPercentDraft}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.currentTarget.blur();
                            }
                          }}
                          className="w-20 min-h-[44px] px-2.5 py-1.5 text-right bg-white border border-[#C5CBD4] rounded-lg text-sm font-bold text-[#0F172A] font-mono tabular-nums focus:outline-none focus:border-[#0F172A] disabled:opacity-60"
                        />
                        <span className="text-xs font-bold text-[#334155]">%</span>
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <input
                        type="range"
                        min={MIN_SHOP_FABRIC_ADVANCE_PERCENT}
                        max={MAX_SHOP_FABRIC_ADVANCE_PERCENT}
                        step={5}
                        disabled={!canEdit}
                        value={activeRule.percent}
                        onChange={(e) => {
                          const nextVal = sanitizeShopFabricAdvancePercent(Number(e.target.value));
                          setPercentDraft(String(nextVal));
                          updateActiveRule({ percent: nextVal });
                        }}
                        className="w-full accent-[#0F172A] cursor-pointer disabled:opacity-60"
                      />
                      <div className="flex items-center justify-between text-[11px] text-[#64748B] font-mono tabular-nums">
                        <span>{fmtNum(MIN_SHOP_FABRIC_ADVANCE_PERCENT)}%</span>
                        <span>{fmtNum(50)}%</span>
                        <span>{fmtNum(MAX_SHOP_FABRIC_ADVANCE_PERCENT)}%</span>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 pt-0.5">
                      <span className="text-[11px] font-semibold text-[#475569]">
                        {t('Quick Presets:', 'দ্রুত নির্বাচন:')}
                      </span>
                      {SHOP_FABRIC_ADVANCE_PRESETS.map((preset) => {
                        const isActive = activeRule.percent === preset;
                        return (
                          <button
                            key={preset}
                            type="button"
                            disabled={!canEdit}
                            onClick={() => {
                              setPercentDraft(String(preset));
                              updateActiveRule({ percent: preset });
                            }}
                            className={`min-h-[40px] px-3 py-1.5 rounded-lg text-xs font-bold font-mono tabular-nums border transition-colors cursor-pointer disabled:opacity-60 whitespace-nowrap ${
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
                  </>
                )}

                {activeRule.mode === 'fixed' && (
                  <>
                    <div className="flex items-center justify-between gap-2">
                      <label className="text-xs font-bold text-[#0F172A] flex items-center gap-1.5">
                        <Banknote className="w-3.5 h-3.5 text-[#334155]" />
                        <span>{t('Fixed Advance Amount (BDT)', 'নির্দিষ্ট অগ্রিম টাকা (৳)')}</span>
                      </label>
                      <div className="flex items-center gap-1.5">
                        <span className="text-xs font-bold text-[#334155]">৳</span>
                        <input
                          type="number"
                          inputMode="numeric"
                          min={MIN_ADVANCE_FIXED_AMOUNT}
                          max={MAX_ADVANCE_FIXED_AMOUNT}
                          step={1}
                          disabled={!canEdit}
                          value={fixedDraft}
                          onFocus={() => setEditingField('fixed')}
                          onChange={(e) => handleFixedDraftChange(e.target.value)}
                          onBlur={commitFixedDraft}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.currentTarget.blur();
                            }
                          }}
                          className="w-24 min-h-[44px] px-2.5 py-1.5 text-right bg-white border border-[#C5CBD4] rounded-lg text-sm font-bold text-[#0F172A] font-mono tabular-nums focus:outline-none focus:border-[#0F172A] disabled:opacity-60"
                        />
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 pt-0.5">
                      <span className="text-[11px] font-semibold text-[#475569]">
                        {t('Quick Presets:', 'দ্রুত নির্বাচন:')}
                      </span>
                      {ADVANCE_FIXED_PRESETS.map((preset) => {
                        const isActive = activeRule.fixedAmount === preset;
                        return (
                          <button
                            key={preset}
                            type="button"
                            disabled={!canEdit}
                            onClick={() => {
                              setFixedDraft(String(preset));
                              updateActiveRule({ fixedAmount: preset });
                            }}
                            className={`min-h-[40px] px-3 py-1.5 rounded-lg text-xs font-bold font-mono tabular-nums border transition-colors cursor-pointer disabled:opacity-60 whitespace-nowrap ${
                              isActive
                                ? 'bg-[#0F172A] text-white border-[#0F172A]'
                                : 'bg-white text-[#1E293B] border-[#C5CBD4] hover:border-[#0F172A]'
                            }`}
                          >
                            {fmtMoney(preset)}
                          </button>
                        );
                      })}
                    </div>

                    <p className="text-[11px] text-[#475569] leading-relaxed">
                      {t(
                        'Customer pays this flat amount online now and the remaining balance on delivery. If the order total is smaller than this amount, advance is automatically capped at the order total.',
                        'কাস্টমার এখন এই নির্দিষ্ট টাকা অনলাইনে অগ্রিম দেবেন এবং বাকি টাকা ডেলিভারির সময় দেবেন। অর্ডারের মোট বিল এই টাকার চেয়ে কম হলে অর্ডার বিলের সমান অগ্রিম প্রযোজ্য হবে।'
                      )}
                    </p>
                  </>
                )}
              </div>

              {/* Right: Live Checkout Preview */}
              <div className="lg:col-span-5 bg-white rounded-xl border border-[#DCE0E6] p-4 flex flex-col justify-between space-y-3">
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-[#0F172A] flex items-center gap-1.5">
                      <CreditCard className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                      <span>{t('Live Checkout Preview', 'লাইভ চেকআউট হিসাব')}</span>
                    </span>
                    <span className="text-[11px] font-semibold text-[#475569] font-mono tabular-nums whitespace-nowrap">
                      {t('Items:', 'পণ্য:')} {fmtMoney(sampleItemSubtotal)}
                    </span>
                  </div>

                  {/* Delivery Scenario Selector for Preview */}
                  <div className="grid grid-cols-3 gap-1 p-1 bg-[#F6F4EF] rounded-lg">
                    {(
                      [
                        { id: 'ctg' as PreviewDeliveryScenario, en: 'Ctg City', bn: 'চট্টগ্রাম' },
                        { id: 'nationwide' as PreviewDeliveryScenario, en: 'Outside', bn: 'বাইরে' },
                        { id: 'free' as PreviewDeliveryScenario, en: 'Free Deliv.', bn: 'ফ্রি ডেলি.' },
                      ] as const
                    ).map((sc) => (
                      <button
                        key={sc.id}
                        type="button"
                        onClick={() => setPreviewScenario(sc.id)}
                        className={`min-h-[32px] px-1.5 py-1 rounded-md text-[11px] font-semibold transition-colors cursor-pointer truncate ${
                          previewScenario === sc.id
                            ? 'bg-white text-[#0F172A] shadow-2xs'
                            : 'text-[#475569] hover:text-[#0F172A]'
                        }`}
                      >
                        {t(sc.en, sc.bn)}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="divide-y divide-[#EEF0F3] text-xs">
                  <div className="flex items-center justify-between py-1.5">
                    <span className="text-[#475569]">
                      {t('Order Total (incl. delivery)', 'মোট বিল (ডেলিভারিসহ)')}
                    </span>
                    <span className="font-bold text-[#0F172A] font-mono tabular-nums">
                      {fmtMoney(sampleGrandTotal)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between py-1.5">
                    <span className="text-[#475569]">
                      {t('Online Advance Now', 'এখন অনলাইনে অগ্রিম')}
                    </span>
                    <span className="font-bold text-emerald-800 font-mono tabular-nums">
                      {fmtMoney(previewAdvance)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between py-1.5">
                    <span className="text-[#475569]">
                      {t('Remaining Cash on Delivery', 'ডেলিভারিতে বাকি (COD)')}
                    </span>
                    <span className="font-bold text-[#0F172A] font-mono tabular-nums">
                      {fmtMoney(previewCodRemaining)}
                    </span>
                  </div>
                </div>

                <p className="text-[11px] text-[#475569] leading-relaxed">
                  {previewAdvance === 0
                    ? activeRule.mode === 'delivery_charge' && sampleDeliveryFee === 0
                      ? t(
                          'Free delivery (৳0) unlocks full Cash on Delivery with ৳0 advance required.',
                          'ফ্রি ডেলিভারি (৳০) হওয়ায় কোনো অগ্রিম ছাড়াই সম্পূর্ণ ক্যাশ অন ডেলিভারি চালু থাকবে।'
                        )
                      : activeRule.mode === 'percentage'
                      ? t(
                          'Advance is set to 0% (৳0) — customers can use full Cash on Delivery in COD-enabled districts.',
                          'অগ্রিম ০% (৳০) নির্ধারিত থাকায় COD সচল জেলায় কাস্টমার সম্পূর্ণ ক্যাশ অন ডেলিভারি নিতে পারবেন।'
                        )
                      : t(
                          'Advance is set to ৳0 — customers can use full Cash on Delivery in COD-enabled districts.',
                          'অগ্রিম ৳০ নির্ধারিত থাকায় COD সচল জেলায় কাস্টমার সম্পূর্ণ ক্যাশ অন ডেলিভারি নিতে পারবেন।'
                        )
                    : previewCodRemaining === 0
                    ? t(
                        'Full online payment is required before order processing.',
                        'অর্ডার প্রসেস করার আগে সম্পূর্ণ বিল অনলাইনে পরিশোধ করতে হবে।'
                      )
                    : t(
                        'Customer can pay the advance online + remaining COD (in COD-enabled districts), or pay 100% online.',
                        'কাস্টমার অনলাইনে অগ্রিম + বাকি COD (সচল জেলায়) অথবা ১০০% অনলাইন পেমেন্ট বেছে নিতে পারবেন।'
                      )}
                </p>
              </div>
            </div>
          </div>
        ) : (
          <div className="flex items-center gap-2.5 rounded-xl bg-[#F6F4EF] px-3.5 py-3 text-xs text-[#475569]">
            <ShieldCheck className="w-4 h-4 text-[#64748B] shrink-0" />
            <span>
              {t(
                `Advance payment rule is OFF for ${meta.titleEn}. Customers can use full Cash on Delivery in any COD-enabled district.`,
                `${meta.titleBn}-এর জন্য অগ্রিম পেমেন্ট নিয়ম বর্তমানে বন্ধ। COD সচল জেলায় সম্পূর্ণ ক্যাশ অন ডেলিভারি নেওয়া যাবে।`
              )}
            </span>
          </div>
        )}
      </div>

      {/* Mixed Cart & District COD Footnote */}
      <div className="flex items-start gap-2 pt-3 border-t border-[#E5E7EB] text-[11px] text-[#475569]">
        <Info className="w-3.5 h-3.5 text-[#334155] shrink-0 mt-0.5" />
        <p className="leading-relaxed">
          {t(
            'Mixed carts & District COD: If a cart combines multiple divisions, each active rule applies fairly and the delivery fee is charged at most once. In districts where COD is disabled below, 100% online payment is always enforced.',
            'মিক্সড কার্ট ও জেলা COD: একই কার্টে একাধিক বিভাগের পণ্য থাকলে প্রতিটি চালু নিয়ম আলাদাভাবে হিসাব হয় এবং ডেলিভারি চার্জ সর্বোচ্চ একবার যোগ হয়। নিচে COD বন্ধ থাকা জেলায় সর্বদা ১০০% অনলাইন পেমেন্ট বাধ্যতামূলক।'
          )}
        </p>
      </div>
    </div>
  );
};
