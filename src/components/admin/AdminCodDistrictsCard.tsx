import React, { useMemo, useState } from 'react';
import {
  BANGLADESH_64_DISTRICTS,
  BANGLADESH_DIVISIONS,
  DistrictGeo,
} from '../../data/bangladeshGeo';
import {
  ALL_BANGLADESH_DISTRICT_IDS,
  COD_PRESET_CHATTOGRAM_ONLY,
  COD_PRESET_MAJOR_CITIES,
  resolveEffectiveCodAllowedDistricts,
} from '../../utils/codEligibility';
import { toBengaliNumerals } from '../../utils/currency';
import {
  Banknote,
  Search,
  Check,
  X,
  AlertTriangle,
  CheckSquare,
  Square,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';

interface AdminCodDistrictsCardProps {
  codAllowedDistricts?: string[] | null;
  canEdit: boolean;
  isBn: boolean;
  t: (en: string, bn: string) => string;
  onChange: (nextAllowedDistrictIds: string[]) => void;
}

type StatusFilter = 'all' | 'enabled' | 'disabled';

const DIVISION_DISPLAY_ORDER = [
  'chattogram',
  'dhaka',
  'sylhet',
  'rajshahi',
  'khulna',
  'barishal',
  'rangpur',
  'mymensingh',
];

export const AdminCodDistrictsCard: React.FC<AdminCodDistrictsCardProps> = ({
  codAllowedDistricts,
  canEdit,
  isBn,
  t,
  onChange,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [expandedDivisions, setExpandedDivisions] = useState<Record<string, boolean>>({
    chattogram: true,
  });

  const fmtNum = (val: number | string) => (isBn ? toBengaliNumerals(val) : String(val));

  const effectiveAllowedIds = useMemo(
    () => resolveEffectiveCodAllowedDistricts(codAllowedDistricts),
    [codAllowedDistricts]
  );

  const allowedSet = useMemo(() => new Set(effectiveAllowedIds), [effectiveAllowedIds]);

  const totalCount = ALL_BANGLADESH_DISTRICT_IDS.length;
  const enabledCount = allowedSet.size;
  const disabledCount = totalCount - enabledCount;

  const districtsById = useMemo(() => {
    const map = new Map<string, DistrictGeo>();
    for (const d of BANGLADESH_64_DISTRICTS) {
      map.set(d.id, d);
    }
    return map;
  }, []);

  const orderedDivisions = useMemo(() => {
    const orderIndex = new Map(DIVISION_DISPLAY_ORDER.map((id, idx) => [id, idx]));
    return [...BANGLADESH_DIVISIONS].sort(
      (a, b) => (orderIndex.get(a.id) ?? 99) - (orderIndex.get(b.id) ?? 99)
    );
  }, []);

  const normalizedQuery = searchQuery.trim().toLowerCase();

  const filteredDivisionGroups = useMemo(() => {
    return orderedDivisions
      .map((div) => {
        const divDistricts = div.districts
          .map((id) => districtsById.get(id))
          .filter((d): d is DistrictGeo => Boolean(d));

        const divEnabledCount = divDistricts.filter((d) => allowedSet.has(d.id)).length;

        const matchingDistricts = divDistricts.filter((d) => {
          const isEnabled = allowedSet.has(d.id);
          if (statusFilter === 'enabled' && !isEnabled) return false;
          if (statusFilter === 'disabled' && isEnabled) return false;

          if (!normalizedQuery) return true;
          return (
            d.nameEn.toLowerCase().includes(normalizedQuery) ||
            d.nameBn.toLowerCase().includes(normalizedQuery) ||
            d.id.toLowerCase().includes(normalizedQuery) ||
            div.nameEn.toLowerCase().includes(normalizedQuery) ||
            div.nameBn.toLowerCase().includes(normalizedQuery)
          );
        });

        return {
          division: div,
          allDistricts: divDistricts,
          matchingDistricts,
          enabledCount: divEnabledCount,
          totalCount: divDistricts.length,
        };
      })
      .filter((group) => group.matchingDistricts.length > 0);
  }, [orderedDivisions, districtsById, allowedSet, statusFilter, normalizedQuery]);

  const commitSet = (nextSet: Set<string>) => {
    if (!canEdit) return;
    onChange(ALL_BANGLADESH_DISTRICT_IDS.filter((id) => nextSet.has(id)));
  };

  const handleToggleDistrict = (districtId: string) => {
    if (!canEdit) return;
    const next = new Set(allowedSet);
    if (next.has(districtId)) {
      next.delete(districtId);
    } else {
      next.add(districtId);
    }
    commitSet(next);
  };

  const handleToggleDivision = (districtIds: string[], allCurrentlyEnabled: boolean) => {
    if (!canEdit) return;
    const next = new Set(allowedSet);
    for (const id of districtIds) {
      if (allCurrentlyEnabled) {
        next.delete(id);
      } else {
        next.add(id);
      }
    }
    commitSet(next);
  };

  const handleApplyPreset = (presetIds: string[]) => {
    if (!canEdit) return;
    commitSet(new Set(presetIds));
  };

  const isPresetActive = (presetIds: string[]) =>
    presetIds.length === enabledCount && presetIds.every((id) => allowedSet.has(id));

  const autoExpandAll = normalizedQuery.length > 0 || statusFilter !== 'all';

  return (
    <div className="bg-[#FCFBF8] rounded-2xl border border-[#DCE0E6] p-4 sm:p-5 space-y-4">
      {/* Header Row */}
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2.5 pb-3.5 border-b border-[#DCE0E6]">
        <div className="min-w-0">
          <h2 className="text-sm sm:text-base font-bold text-[#0F172A] flex items-center gap-2">
            <Banknote className="w-4 h-4 text-[#1E293B] shrink-0" />
            <span>
              {t(
                'District-wise Cash on Delivery (COD) Control',
                'জেলাভিত্তিক ক্যাশ অন ডেলিভারি (COD) নিয়ন্ত্রণ'
              )}
            </span>
          </h2>
          <p className="text-xs text-[#475569] mt-0.5 leading-relaxed">
            {t(
              'Choose which of Bangladesh’s 64 districts allow Cash on Delivery. Applies to both Custom Tailoring and Ready-Made orders; disabled districts require online payment.',
              'বাংলাদেশের ৬৪টি জেলার কোন কোন জেলায় ক্যাশ অন ডেলিভারি চালু থাকবে তা নির্বাচন করুন। কাস্টম টেইলারিং ও রেডিমেড উভয় অর্ডারেই এটি প্রযোজ্য; বন্ধ থাকা জেলায় অনলাইন পেমেন্ট বাধ্যতামূলক হবে।'
            )}
          </p>
        </div>

        {/* Clean Zero-Pill Tabular KPI Counter */}
        <div className="text-xs font-mono tabular-nums font-bold text-[#0F172A] shrink-0 whitespace-nowrap">
          <span className="text-emerald-700">
            {fmtNum(enabledCount)} / {fmtNum(totalCount)} {t('Enabled', 'চালু')}
          </span>
          {disabledCount > 0 && (
            <span className="text-[#475569] font-semibold">
              {' · '}
              {fmtNum(disabledCount)} {t('Off', 'বন্ধ')}
            </span>
          )}
        </div>
      </div>

      {/* Warning Notice if COD is disabled in all 64 districts */}
      {enabledCount === 0 && (
        <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-950 flex items-start gap-2">
          <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
          <span className="leading-relaxed">
            {t(
              'Cash on Delivery is turned off in all 64 districts. Customers across Bangladesh will only be able to pay online (bKash, Nagad, or Card).',
              'সব ৬৪টি জেলাতেই ক্যাশ অন ডেলিভারি বন্ধ করা হয়েছে। সারা বাংলাদেশের গ্রাহকেরা শুধুমাত্র অনলাইন পেমেন্ট (বিকাশ, নগদ বা কার্ড) ব্যবহার করে অর্ডার করতে পারবেন।'
            )}
          </span>
        </div>
      )}

      {/* Search, Filter & Quick Preset Toolbar */}
      <div className="space-y-3">
        <div className="flex flex-col md:flex-row md:items-center gap-2.5">
          {/* Search Input */}
          <div className="relative flex-1 min-w-0">
            <Search className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={t(
                'Search district or division (e.g. Dhaka, চট্টগ্রাম, Sylhet)...',
                'জেলা বা বিভাগের নাম লিখুন (যেমন: চট্টগ্রাম, ঢাকা, Sylhet)...'
              )}
              className="w-full min-h-[44px] pl-9 pr-10 py-2 bg-[#F6F4EF] border border-[#C5CBD4] rounded-xl text-sm sm:text-xs text-[#0F172A] placeholder:text-[#64748B] focus:outline-none focus:bg-[#FCFBF8] focus:border-[#1E293B]"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label={t('Clear search', 'সার্চ মুছুন')}
                className="absolute right-1.5 top-1/2 -translate-y-1/2 w-8 h-8 flex items-center justify-center rounded-lg text-[#64748B] hover:text-[#0F172A] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          {/* Segmented Status Filter */}
          <div className="grid grid-cols-3 bg-[#EFECE6] p-1 rounded-xl border border-[#DCE0E6] text-xs shrink-0">
            {[
              { id: 'all' as const, label: `${t('All', 'সব')} (${fmtNum(totalCount)})` },
              { id: 'enabled' as const, label: `${t('COD On', 'চালু')} (${fmtNum(enabledCount)})` },
              { id: 'disabled' as const, label: `${t('COD Off', 'বন্ধ')} (${fmtNum(disabledCount)})` },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setStatusFilter(tab.id)}
                className={`min-h-[40px] px-2.5 sm:px-3 py-1.5 rounded-lg font-semibold cursor-pointer whitespace-nowrap tabular-nums transition-colors ${
                  statusFilter === tab.id
                    ? 'bg-[#1E293B] text-[#FCFBF8]'
                    : 'text-[#334155] hover:text-[#0F172A]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {/* Quick Presets Row */}
        {canEdit && (
          <div className="space-y-1.5">
            <span className="text-[11px] font-semibold text-[#475569] block">
              {t('Quick Presets', 'দ্রুত নির্বাচন')}
            </span>
            <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 text-xs">
              <button
                type="button"
                onClick={() => handleApplyPreset(ALL_BANGLADESH_DISTRICT_IDS)}
                className={`min-h-[44px] px-3 py-2 rounded-xl border font-semibold cursor-pointer transition-colors text-center whitespace-nowrap ${
                  isPresetActive(ALL_BANGLADESH_DISTRICT_IDS)
                    ? 'bg-[#1E293B] text-[#FCFBF8] border-[#1E293B]'
                    : 'bg-[#F6F4EF] hover:bg-[#EFECE6] text-[#0F172A] border-[#C5CBD4]'
                }`}
              >
                {t('All 64 Districts', 'সব ৬৪ জেলা চালু')}
              </button>
              <button
                type="button"
                onClick={() => handleApplyPreset(COD_PRESET_CHATTOGRAM_ONLY)}
                className={`min-h-[44px] px-3 py-2 rounded-xl border font-semibold cursor-pointer transition-colors text-center whitespace-nowrap ${
                  isPresetActive(COD_PRESET_CHATTOGRAM_ONLY)
                    ? 'bg-[#1E293B] text-[#FCFBF8] border-[#1E293B]'
                    : 'bg-[#F6F4EF] hover:bg-[#EFECE6] text-[#0F172A] border-[#C5CBD4]'
                }`}
              >
                {t('Chattogram Only', 'শুধু চট্টগ্রাম জেলা')}
              </button>
              <button
                type="button"
                onClick={() => handleApplyPreset(COD_PRESET_MAJOR_CITIES)}
                className={`min-h-[44px] px-3 py-2 rounded-xl border font-semibold cursor-pointer transition-colors text-center whitespace-nowrap ${
                  isPresetActive(COD_PRESET_MAJOR_CITIES)
                    ? 'bg-[#1E293B] text-[#FCFBF8] border-[#1E293B]'
                    : 'bg-[#F6F4EF] hover:bg-[#EFECE6] text-[#0F172A] border-[#C5CBD4]'
                }`}
              >
                {t('CTG, DHK, SYL', 'চট্টগ্রাম, ঢাকা, সিলেট')}
              </button>
              <button
                type="button"
                onClick={() => handleApplyPreset([])}
                className={`min-h-[44px] px-3 py-2 rounded-xl border font-semibold cursor-pointer transition-colors text-center whitespace-nowrap ${
                  enabledCount === 0
                    ? 'bg-rose-700 text-white border-rose-700'
                    : 'bg-[#F6F4EF] hover:bg-rose-50 text-[#334155] hover:text-rose-800 border-[#C5CBD4]'
                }`}
              >
                {t('Online Only', 'সব বন্ধ (শুধু অনলাইন)')}
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Collapsible Division-Grouped 64 Districts (No nested double-scroll trap!) */}
      {filteredDivisionGroups.length === 0 ? (
        <div className="p-6 rounded-xl bg-[#F6F4EF] border border-[#DCE0E6] text-center space-y-2.5">
          <p className="text-xs font-semibold text-[#334155]">
            {t(
              'No districts match your current search or filter.',
              'আপনার সার্চ বা ফিল্টারের সাথে কোনো জেলা মেলেনি।'
            )}
          </p>
          <button
            type="button"
            onClick={() => {
              setSearchQuery('');
              setStatusFilter('all');
            }}
            className="min-h-[44px] px-4 py-2 rounded-xl bg-[#FCFBF8] hover:bg-[#EFECE6] border border-[#C5CBD4] text-xs font-semibold text-[#0F172A] cursor-pointer"
          >
            {t('Reset Filter', 'ফিল্টার রিসেট করুন')}
          </button>
        </div>
      ) : (
        <div className="space-y-2.5">
          {filteredDivisionGroups.map(
            ({ division, allDistricts, matchingDistricts, enabledCount: divEnabled, totalCount: divTotal }) => {
              const allDivEnabled = divEnabled === divTotal;
              const isExpanded = autoExpandAll || Boolean(expandedDivisions[division.id]);

              return (
                <div
                  key={division.id}
                  className="rounded-xl border border-[#DCE0E6] bg-[#F6F4EF]/65 overflow-hidden"
                >
                  {/* Collapsible Division Group Header */}
                  <div className="px-3 sm:px-3.5 py-2 bg-[#EFECE6]/80 flex items-center justify-between gap-2">
                    <button
                      type="button"
                      aria-expanded={isExpanded}
                      onClick={() =>
                        setExpandedDivisions((prev) => ({
                          ...prev,
                          [division.id]: !isExpanded,
                        }))
                      }
                      className="flex items-center gap-2 min-w-0 flex-1 min-h-[44px] text-left cursor-pointer"
                    >
                      {isExpanded ? (
                        <ChevronUp className="w-4 h-4 text-[#334155] shrink-0" />
                      ) : (
                        <ChevronDown className="w-4 h-4 text-[#334155] shrink-0" />
                      )}
                      <span className="text-xs font-bold text-[#0F172A] truncate">
                        {isBn
                          ? `${division.nameBn} বিভাগ`
                          : `${division.nameEn} Division`}
                      </span>
                      <span className="text-[11px] font-mono tabular-nums font-semibold text-[#475569] shrink-0">
                        · {fmtNum(divEnabled)}/{fmtNum(divTotal)}
                      </span>
                    </button>

                    {canEdit && (
                      <button
                        type="button"
                        onClick={() =>
                          handleToggleDivision(
                            allDistricts.map((d) => d.id),
                            allDivEnabled
                          )
                        }
                        className="min-h-[40px] px-3 py-1.5 rounded-xl bg-[#FCFBF8] hover:bg-[#1E293B] hover:text-[#FCFBF8] border border-[#C5CBD4] text-xs font-semibold text-[#334155] flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 transition-colors"
                      >
                        {allDivEnabled ? (
                          <>
                            <Square className="w-3.5 h-3.5" />
                            <span>{t('Disable', 'বন্ধ করুন')}</span>
                          </>
                        ) : (
                          <>
                            <CheckSquare className="w-3.5 h-3.5" />
                            <span>{t('Enable', 'চালু করুন')}</span>
                          </>
                        )}
                      </button>
                    )}
                  </div>

                  {/* Districts Checkboxes Grid */}
                  {isExpanded && (
                    <div className="p-2.5 border-t border-[#DCE0E6] grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2">
                      {matchingDistricts.map((district) => {
                        const isEnabled = allowedSet.has(district.id);
                        return (
                          <button
                            key={district.id}
                            type="button"
                            disabled={!canEdit}
                            onClick={() => handleToggleDistrict(district.id)}
                            aria-pressed={isEnabled}
                            className={`min-h-[48px] px-3 py-2 rounded-xl border text-left flex items-center gap-2.5 transition-colors ${
                              canEdit ? 'cursor-pointer' : 'cursor-default opacity-80'
                            } ${
                              isEnabled
                                ? 'bg-[#FCFBF8] border-emerald-300 hover:border-emerald-500 text-[#0F172A]'
                                : 'bg-[#EFECE6]/75 border-[#DCE0E6] hover:border-[#94A3B8] text-[#64748B]'
                            }`}
                          >
                            <span
                              className={`w-4 h-4 rounded flex items-center justify-center shrink-0 border transition-colors ${
                                isEnabled
                                  ? 'bg-emerald-700 border-emerald-700 text-white'
                                  : 'bg-[#FCFBF8] border-[#94A3B8] text-transparent'
                              }`}
                            >
                              <Check className="w-3 h-3 stroke-[3]" />
                            </span>
                            <span className="min-w-0 flex-1">
                              <span
                                className={`block text-xs font-semibold truncate leading-tight ${
                                  isEnabled ? 'text-[#0F172A]' : 'text-[#475569] line-through decoration-[#94A3B8]'
                                }`}
                              >
                                {isBn ? district.nameBn : district.nameEn}
                              </span>
                              <span className="block text-[10px] text-[#64748B] truncate mt-0.5">
                                {isBn ? district.nameEn : district.nameBn}
                              </span>
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            }
          )}
        </div>
      )}
    </div>
  );
};
