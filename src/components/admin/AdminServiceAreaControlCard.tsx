import React, { useMemo, useState } from 'react';
import {
  BANGLADESH_64_DISTRICTS,
  BANGLADESH_DIVISIONS,
  DistrictGeo,
  getDistrictById,
} from '../../data/bangladeshGeo';
import { FreePickupZone } from '../../types/tailor';
import {
  MAX_DISABLED_AREA_NOTICE_LENGTH,
  makeThanaKey,
  parseThanaKey,
  resolveEffectiveAreaAvailabilityConfig,
} from '../../utils/areaAvailability';
import { toBengaliNumerals } from '../../utils/currency';
import {
  Ban,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  MapPin,
  MessageSquareWarning,
  RotateCcw,
  Search,
  X,
} from 'lucide-react';

export interface ServiceAreaAvailabilityPatch {
  disabledDistricts: string[];
  disabledThanas: string[];
  disabledLocalZoneIds: string[];
  disabledAreaNoticeEn: string;
  disabledAreaNoticeBn: string;
}

interface AdminServiceAreaControlCardProps {
  disabledDistricts?: string[] | null;
  disabledThanas?: string[] | null;
  disabledLocalZoneIds?: string[] | null;
  disabledAreaNoticeEn?: string | null;
  disabledAreaNoticeBn?: string | null;
  freePickupZones: FreePickupZone[];
  canEdit: boolean;
  isBn: boolean;
  t: (en: string, bn: string) => string;
  onChange: (patch: ServiceAreaAvailabilityPatch) => void;
}

type AreaFilterMode = 'all' | 'disabled' | 'active';

const DISTRICT_BY_ID: ReadonlyMap<string, DistrictGeo> = new Map(
  BANGLADESH_64_DISTRICTS.map((d) => [d.id, d])
);

const LEGACY_SEARCH_ALIASES: Record<string, string[]> = {
  chattogram: ['chittagong', 'ctg'],
  cumilla: ['comilla'],
  bogura: ['bogra'],
  barishal: ['barisal'],
  jashore: ['jessore'],
  chapainawabganj: ['nawabganj'],
  coxsbazar: ['cox bazar', "cox's bazar"],
};

export const AdminServiceAreaControlCard: React.FC<AdminServiceAreaControlCardProps> = ({
  disabledDistricts,
  disabledThanas,
  disabledLocalZoneIds,
  disabledAreaNoticeEn,
  disabledAreaNoticeBn,
  freePickupZones,
  canEdit,
  isBn,
  t,
  onChange,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [filterMode, setFilterMode] = useState<AreaFilterMode>('all');
  const [expandedDivisions, setExpandedDivisions] = useState<Record<string, boolean>>({
    chattogram: true,
    dhaka: true,
  });
  const [expandedDistricts, setExpandedDistricts] = useState<Record<string, boolean>>({});
  const [noticeOpen, setNoticeOpen] = useState(
    Boolean((disabledAreaNoticeEn || '').trim() || (disabledAreaNoticeBn || '').trim())
  );
  const [confirmEnableAll, setConfirmEnableAll] = useState(false);

  const fmtNum = (n: number | string) => (isBn ? toBengaliNumerals(n) : String(n));

  const effective = useMemo(
    () =>
      resolveEffectiveAreaAvailabilityConfig({
        disabledDistricts,
        disabledThanas,
        disabledLocalZoneIds,
        disabledAreaNoticeEn,
        disabledAreaNoticeBn,
        freePickupZones,
      }),
    [
      disabledDistricts,
      disabledThanas,
      disabledLocalZoneIds,
      disabledAreaNoticeEn,
      disabledAreaNoticeBn,
      freePickupZones,
    ]
  );

  const disabledDistrictSet = useMemo(
    () => new Set(effective.disabledDistricts),
    [effective.disabledDistricts]
  );
  const disabledThanaSet = useMemo(
    () => new Set(effective.disabledThanas),
    [effective.disabledThanas]
  );
  const disabledZoneSet = useMemo(
    () => new Set(effective.disabledLocalZoneIds),
    [effective.disabledLocalZoneIds]
  );

  const disabledThanaCountByDistrict = useMemo(() => {
    const map = new Map<string, number>();
    for (const key of effective.disabledThanas) {
      const parsed = parseThanaKey(key);
      if (!parsed) continue;
      map.set(parsed.districtId, (map.get(parsed.districtId) || 0) + 1);
    }
    return map;
  }, [effective.disabledThanas]);

  const totalDisabledCount =
    effective.disabledDistricts.length +
    effective.disabledThanas.length +
    effective.disabledLocalZoneIds.length;
  const activeDistrictCount = BANGLADESH_64_DISTRICTS.length - effective.disabledDistricts.length;

  const emitChange = (partial: Partial<ServiceAreaAvailabilityPatch>) => {
    if (!canEdit) return;
    onChange({
      disabledDistricts: partial.disabledDistricts ?? effective.disabledDistricts,
      disabledThanas: partial.disabledThanas ?? effective.disabledThanas,
      disabledLocalZoneIds: partial.disabledLocalZoneIds ?? effective.disabledLocalZoneIds,
      disabledAreaNoticeEn: partial.disabledAreaNoticeEn ?? effective.disabledAreaNoticeEn,
      disabledAreaNoticeBn: partial.disabledAreaNoticeBn ?? effective.disabledAreaNoticeBn,
    });
  };

  const toggleDistrictDisabled = (districtId: string) => {
    const nextSet = new Set(disabledDistrictSet);
    if (nextSet.has(districtId)) {
      nextSet.delete(districtId);
    } else {
      nextSet.add(districtId);
    }
    emitChange({
      disabledDistricts: BANGLADESH_64_DISTRICTS.map((d) => d.id).filter((id) => nextSet.has(id)),
    });
  };

  const toggleDivisionDisabled = (divisionDistrictIds: string[], shouldDisableAll: boolean) => {
    const nextSet = new Set(disabledDistrictSet);
    for (const id of divisionDistrictIds) {
      if (shouldDisableAll) nextSet.add(id);
      else nextSet.delete(id);
    }
    emitChange({
      disabledDistricts: BANGLADESH_64_DISTRICTS.map((d) => d.id).filter((id) => nextSet.has(id)),
    });
  };

  const toggleThanaDisabled = (districtId: string, thanaId: string) => {
    const key = makeThanaKey(districtId, thanaId);
    const nextSet = new Set(disabledThanaSet);
    if (nextSet.has(key)) {
      nextSet.delete(key);
    } else {
      nextSet.add(key);
    }
    emitChange({ disabledThanas: Array.from(nextSet) });
  };

  const toggleLocalZoneDisabled = (zoneId: string) => {
    const nextSet = new Set(disabledZoneSet);
    if (nextSet.has(zoneId)) {
      nextSet.delete(zoneId);
    } else {
      nextSet.add(zoneId);
    }
    emitChange({ disabledLocalZoneIds: Array.from(nextSet) });
  };

  const handleEnableAllAreas = () => {
    emitChange({
      disabledDistricts: [],
      disabledThanas: [],
      disabledLocalZoneIds: [],
    });
    setConfirmEnableAll(false);
  };

  const normalizedQuery = searchQuery.trim().toLowerCase();

  const matchesZone = (zone: FreePickupZone): boolean => {
    const isBlocked = disabledZoneSet.has(zone.id);
    if (filterMode === 'disabled' && !isBlocked) return false;
    if (filterMode === 'active' && isBlocked) return false;
    if (!normalizedQuery) return true;
    return (
      zone.nameEn.toLowerCase().includes(normalizedQuery) ||
      (zone.nameBn || '').toLowerCase().includes(normalizedQuery) ||
      zone.id.toLowerCase().includes(normalizedQuery)
    );
  };

  const filteredZones = useMemo(
    () => freePickupZones.filter(matchesZone),
    [freePickupZones, disabledZoneSet, filterMode, normalizedQuery]
  );

  const filteredDivisions = useMemo(() => {
    return BANGLADESH_DIVISIONS.map((div) => {
      const divMatchesQuery =
        normalizedQuery.length > 0 &&
        (div.nameEn.toLowerCase().includes(normalizedQuery) ||
          div.nameBn.toLowerCase().includes(normalizedQuery));

      const districts = div.districts
        .map((id) => DISTRICT_BY_ID.get(id))
        .filter((d): d is DistrictGeo => Boolean(d))
        .map((district) => {
          const isDistDisabled = disabledDistrictSet.has(district.id);
          const distThanaDisabledCount = disabledThanaCountByDistrict.get(district.id) || 0;
          const aliases = LEGACY_SEARCH_ALIASES[district.id] || [];

          const distMatchesQuery =
            !normalizedQuery ||
            divMatchesQuery ||
            district.nameEn.toLowerCase().includes(normalizedQuery) ||
            district.nameBn.toLowerCase().includes(normalizedQuery) ||
            district.id.toLowerCase().includes(normalizedQuery) ||
            aliases.some((a) => a.includes(normalizedQuery));

          const matchingThanas = district.thanas.filter((thana) => {
            const thanaKey = makeThanaKey(district.id, thana.id);
            const thanaBlocked = isDistDisabled || disabledThanaSet.has(thanaKey);
            if (filterMode === 'disabled' && !thanaBlocked) return false;
            if (filterMode === 'active' && thanaBlocked) return false;
            if (!normalizedQuery || distMatchesQuery) return true;
            return (
              thana.nameEn.toLowerCase().includes(normalizedQuery) ||
              thana.nameBn.toLowerCase().includes(normalizedQuery) ||
              thana.id.toLowerCase().includes(normalizedQuery)
            );
          });

          const thanaMatchedQueryDirectly =
            normalizedQuery.length > 0 &&
            !distMatchesQuery &&
            matchingThanas.length > 0;

          // Visibility check under filterMode
          if (filterMode === 'disabled') {
            if (!isDistDisabled && distThanaDisabledCount === 0) return null;
          } else if (filterMode === 'active') {
            if (isDistDisabled) return null;
          }

          if (!distMatchesQuery && matchingThanas.length === 0) return null;

          return {
            district,
            isDistDisabled,
            distThanaDisabledCount,
            visibleThanas: matchingThanas,
            autoExpandThanas:
              thanaMatchedQueryDirectly ||
              (filterMode === 'disabled' && !isDistDisabled && distThanaDisabledCount > 0),
          };
        })
        .filter((item): item is NonNullable<typeof item> => item !== null);

      const allDistrictObjs = div.districts
        .map((id) => DISTRICT_BY_ID.get(id))
        .filter((d): d is DistrictGeo => Boolean(d));
      const disabledInDivCount = allDistrictObjs.filter((d) =>
        disabledDistrictSet.has(d.id)
      ).length;
      const disabledThanasInDivCount = allDistrictObjs.reduce(
        (sum, d) => sum + (disabledThanaCountByDistrict.get(d.id) || 0),
        0
      );

      return {
        division: div,
        districts,
        totalInDiv: allDistrictObjs.length,
        disabledInDivCount,
        disabledThanasInDivCount,
      };
    }).filter((group) => group.districts.length > 0);
  }, [
    disabledDistrictSet,
    disabledThanaSet,
    disabledThanaCountByDistrict,
    filterMode,
    normalizedQuery,
  ]);

  // Quick-review list of currently blocked areas
  const disabledSummaryItems = useMemo(() => {
    const items: Array<{
      key: string;
      type: 'local_zone' | 'district' | 'thana';
      label: string;
      onReenable: () => void;
    }> = [];

    for (const zId of effective.disabledLocalZoneIds) {
      const zone = freePickupZones.find((z) => z.id === zId);
      items.push({
        key: `zone:${zId}`,
        type: 'local_zone',
        label: zone
          ? `${t('Zone', 'জোন')}: ${isBn ? zone.nameBn || zone.nameEn : zone.nameEn}`
          : `${t('Zone', 'জোন')}: ${zId}`,
        onReenable: () => toggleLocalZoneDisabled(zId),
      });
    }

    for (const dId of effective.disabledDistricts) {
      const dist = getDistrictById(dId);
      items.push({
        key: `dist:${dId}`,
        type: 'district',
        label: dist
          ? `${t('District', 'জেলা')}: ${isBn ? dist.nameBn : dist.nameEn}`
          : dId,
        onReenable: () => toggleDistrictDisabled(dId),
      });
    }

    for (const tKey of effective.disabledThanas) {
      const parsed = parseThanaKey(tKey);
      if (!parsed) continue;
      const dist = getDistrictById(parsed.districtId);
      const thana = dist?.thanas.find((th) => th.id === parsed.thanaId);
      if (!dist || !thana) continue;
      items.push({
        key: `thana:${tKey}`,
        type: 'thana',
        label: `${isBn ? thana.nameBn : thana.nameEn} (${isBn ? dist.nameBn : dist.nameEn})`,
        onReenable: () => toggleThanaDisabled(parsed.districtId, parsed.thanaId),
      });
    }

    return items;
  }, [
    effective.disabledLocalZoneIds,
    effective.disabledDistricts,
    effective.disabledThanas,
    freePickupZones,
    isBn,
  ]);

  return (
    <div
      data-testid="admin-service-area-control"
      className="bg-[#FCFBF8] rounded-2xl border border-[#DCE0E6] p-4 sm:p-5 space-y-4"
    >
      {/* Header & Live Tabular Counters */}
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 pb-3.5 border-b border-[#DCE0E6]">
        <div>
          <h2 className="text-sm sm:text-base font-bold text-[#0F172A] flex items-center gap-2">
            <Ban className="w-4 h-4 text-red-700 shrink-0" />
            <span>
              {t(
                'Service Area Availability (Disable / Enable Areas)',
                'সার্ভিস এরিয়া নিয়ন্ত্রণ (এলাকা চালু / বন্ধ)'
              )}
            </span>
          </h2>
          <p className="text-xs text-[#475569] mt-0.5 leading-relaxed">
            {t(
              'Flip one switch to completely disable or re-enable all tailoring services and ready-made orders for any Local Zone, District, or specific Thana/Upazila.',
              'যেকোনো লোকাল জোন, জেলা বা নির্দিষ্ট থানা/উপজেলায় টেইলারিং ও রেডিমেড সব অর্ডার এক সুইচে সম্পূর্ণ বন্ধ বা পুনরায় চালু করুন।'
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0 text-[11px] font-bold tabular-nums">
          <span className="px-2.5 py-1.5 rounded-lg bg-[#F6F4EF] border border-[#DCE0E6] text-[#0F172A]">
            {t('Active Districts', 'চালু জেলা')}: {fmtNum(activeDistrictCount)} /{' '}
            {fmtNum(BANGLADESH_64_DISTRICTS.length)}
          </span>
          {effective.disabledThanas.length > 0 && (
            <span className="px-2.5 py-1.5 rounded-lg bg-red-50 border border-red-200 text-red-800">
              {t('Thanas Off', 'বন্ধ থানা')}: {fmtNum(effective.disabledThanas.length)}
            </span>
          )}
          {effective.disabledLocalZoneIds.length > 0 && (
            <span className="px-2.5 py-1.5 rounded-lg bg-red-50 border border-red-200 text-red-800">
              {t('Zones Blocked', 'বন্ধ জোন')}: {fmtNum(effective.disabledLocalZoneIds.length)}
            </span>
          )}
        </div>
      </div>

      {/* Currently Disabled Areas Quick-Review Strip */}
      {totalDisabledCount > 0 ? (
        <div className="rounded-xl border border-red-200 bg-red-50/80 p-3 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-bold text-red-900 tabular-nums">
              <Ban className="w-3.5 h-3.5 text-red-700 shrink-0" />
              <span>
                {t(
                  `${totalDisabledCount} area${totalDisabledCount > 1 ? 's' : ''} currently disabled for all orders`,
                  `বর্তমানে ${fmtNum(totalDisabledCount)}টি এলাকায় সকল অর্ডার বন্ধ রয়েছে`
                )}
              </span>
            </div>
            {canEdit && !confirmEnableAll && (
              <button
                type="button"
                onClick={() => setConfirmEnableAll(true)}
                className="min-h-[40px] px-3 py-1.5 rounded-xl bg-white hover:bg-red-100/70 border border-red-200 text-xs font-bold text-red-900 flex items-center gap-1.5 cursor-pointer transition-colors"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>{t('Enable All Areas', 'সব এলাকা চালু করুন')}</span>
              </button>
            )}
          </div>
          {canEdit && confirmEnableAll && (
            <div className="p-2.5 rounded-xl bg-white border border-red-300 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-red-950">
                {t(
                  `Re-enable all ${totalDisabledCount} blocked area(s) for orders?`,
                  `বন্ধ থাকা সব ${fmtNum(totalDisabledCount)}টি এলাকায় পুনরায় অর্ডার চালু করবেন?`
                )}
              </span>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={handleEnableAllAreas}
                  className="min-h-[40px] px-3.5 py-1.5 rounded-xl bg-red-700 hover:bg-red-800 text-white text-xs font-bold cursor-pointer"
                >
                  {t('Yes, Enable All', 'হ্যাঁ, সব চালু করুন')}
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmEnableAll(false)}
                  className="min-h-[40px] px-3.5 py-1.5 rounded-xl bg-[#F6F4EF] hover:bg-[#EFECE6] border border-[#C5CBD4] text-[#334155] text-xs font-semibold cursor-pointer"
                >
                  {t('Cancel', 'বাতিল')}
                </button>
              </div>
            </div>
          )}
          <div className="flex flex-wrap gap-1.5">
            {disabledSummaryItems.map((item) => (
              <span
                key={item.key}
                className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-red-950"
              >
                <span>{item.label}</span>
                {canEdit && (
                  <button
                    type="button"
                    onClick={item.onReenable}
                    aria-label={t(`Re-enable ${item.label}`, `${item.label} পুনরায় চালু করুন`)}
                    className="rounded p-0.5 text-red-700 hover:bg-red-100 cursor-pointer"
                  >
                    <X className="w-3 h-3" />
                  </button>
                )}
              </span>
            ))}
          </div>
        </div>
      ) : (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 px-3.5 py-2.5 flex items-center gap-2 text-xs font-semibold text-emerald-900">
          <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
          <span>
            {t(
              'All 64 districts, thanas, and local zones are currently enabled and accepting orders.',
              'বর্তমানে বাংলাদেশের ৬৪টি জেলা, সকল থানা ও লোকাল জোন অর্ডারের জন্য চালু আছে।'
            )}
          </span>
        </div>
      )}

      {/* Search & Filter Controls */}
      <div className="flex flex-col sm:flex-row gap-2.5">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={t(
              'Search district, thana/upazila, or local zone (English / বাংলা)...',
              'জেলা, থানা/উপজেলা বা লোকাল জোন খুঁজুন (বাংলা / English)...'
            )}
            className="w-full min-h-[44px] pl-9 pr-10 py-2 rounded-xl border border-[#C5CBD4] bg-white text-sm sm:text-xs text-[#0F172A] placeholder:text-[#64748B] focus:outline-none focus:border-[#1E293B]"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              aria-label={t('Clear search', 'খোঁজা মুছুন')}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-md text-[#64748B] hover:text-[#0F172A] cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        <div className="flex items-center gap-1 rounded-xl border border-[#DCE0E6] bg-[#F6F4EF] p-1 text-xs shrink-0">
          {(
            [
              { id: 'all', label: t('All', 'সব') },
              {
                id: 'disabled',
                label: `${t('Disabled', 'বন্ধ')} (${fmtNum(totalDisabledCount)})`,
              },
              { id: 'active', label: t('Active', 'চালু') },
            ] as const
          ).map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setFilterMode(opt.id)}
              className={`min-h-[36px] px-3 py-1.5 rounded-lg font-semibold whitespace-nowrap cursor-pointer transition-colors tabular-nums ${
                filterMode === opt.id
                  ? 'bg-[#1E293B] text-[#FCFBF8]'
                  : 'text-[#334155] hover:bg-[#EFECE6]'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {/* Part A: Configured Local Zones */}
      {freePickupZones.length > 0 && (
        <div className="rounded-xl border border-[#DCE0E6] bg-[#F6F4EF]/60 p-3.5 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <MapPin className="w-4 h-4 text-[#1E293B]" />
              <h3 className="text-xs font-bold text-[#0F172A]">
                {t('Local Zones (Store Coverage Zones)', 'লোকাল জোন (স্টোর কভারেজ জোন)')}
              </h3>
            </div>
            <span className="text-[11px] text-[#475569] tabular-nums">
              {t(
                `${freePickupZones.length - effective.disabledLocalZoneIds.length} / ${freePickupZones.length} accepting orders`,
                `${fmtNum(freePickupZones.length - effective.disabledLocalZoneIds.length)} / ${fmtNum(freePickupZones.length)}টি চালু`
              )}
            </span>
          </div>

          {filteredZones.length === 0 ? (
            <p className="text-[11px] text-[#64748B] py-1">
              {t('No local zones match the current filter.', 'এই ফিল্টারে কোনো লোকাল জোন পাওয়া যায়নি।')}
            </p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {filteredZones.map((zone) => {
                const isBlocked = disabledZoneSet.has(zone.id);
                const freePerkPaused = zone.enabled === false;
                return (
                  <div
                    key={zone.id}
                    className={`rounded-xl border px-3 py-2.5 flex items-center justify-between gap-2.5 transition-colors ${
                      isBlocked
                        ? 'bg-red-50/80 border-red-200'
                        : 'bg-white border-[#DCE0E6]'
                    }`}
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-[#0F172A] truncate">
                        {isBn ? zone.nameBn || zone.nameEn : zone.nameEn}
                      </p>
                      <p className="text-[11px] text-[#475569] truncate">
                        {isBlocked
                          ? t('All orders & map pins blocked', 'সকল অর্ডার ও ম্যাপ পিন বন্ধ')
                          : freePerkPaused
                          ? t('Orders allowed (free pickup perk paused)', 'অর্ডার চালু (ফ্রি পিকআপ বন্ধ)')
                          : t('Orders active', 'অর্ডার চালু আছে')}
                      </p>
                    </div>

                    <button
                      type="button"
                      disabled={!canEdit}
                      onClick={() => toggleLocalZoneDisabled(zone.id)}
                      aria-pressed={!isBlocked}
                      className={`min-h-[36px] px-3 py-1.5 rounded-lg text-[11px] font-bold shrink-0 cursor-pointer disabled:opacity-50 transition-colors border ${
                        isBlocked
                          ? 'bg-red-700 hover:bg-red-800 border-red-800 text-white'
                          : 'bg-emerald-50 hover:bg-emerald-100 border-emerald-200 text-emerald-900'
                      }`}
                    >
                      {isBlocked ? t('Disabled', 'বন্ধ') : t('Active', 'চালু')}
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Part B: 64 Districts & Specific Thanas (Grouped by 8 Divisions) */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-xs font-bold text-[#0F172A]">
            {t('64 Districts & Specific Thanas / Upazilas', '৬৪টি জেলা ও নির্দিষ্ট থানা / উপজেলা')}
          </h3>
          <span className="text-[11px] text-[#475569]">
            {t('Tap "Thanas" on any district to block individual areas', 'নির্দিষ্ট থানা বন্ধ করতে জেলার "থানা" বাটনে ট্যাপ করুন')}
          </span>
        </div>

        {filteredDivisions.length === 0 ? (
          <div className="rounded-xl border border-[#DCE0E6] bg-[#F6F4EF]/60 p-6 text-center text-xs text-[#475569]">
            {t('No districts or thanas match your search or filter.', 'আপনার খোঁজা বা ফিল্টারের সাথে কোনো জেলা বা থানা মেলেনি।')}
          </div>
        ) : (
          <div className="space-y-2">
            {filteredDivisions.map(
              ({
                division,
                districts,
                totalInDiv,
                disabledInDivCount,
                disabledThanasInDivCount,
              }) => {
                const isDivExpanded =
                  normalizedQuery.length > 0 ||
                  filterMode === 'disabled' ||
                  Boolean(expandedDivisions[division.id]);
                const allDivDisabled = disabledInDivCount === totalInDiv;

                return (
                  <div
                    key={division.id}
                    className="rounded-xl border border-[#DCE0E6] bg-white overflow-hidden"
                  >
                    {/* Division Header */}
                    <div className="bg-[#F6F4EF] px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedDivisions((prev) => ({
                            ...prev,
                            [division.id]: !isDivExpanded,
                          }))
                        }
                        className="flex items-center gap-2 text-left min-h-[36px] flex-1 cursor-pointer"
                      >
                        {isDivExpanded ? (
                          <ChevronUp className="w-4 h-4 text-[#334155] shrink-0" />
                        ) : (
                          <ChevronDown className="w-4 h-4 text-[#334155] shrink-0" />
                        )}
                        <span className="text-xs font-bold text-[#0F172A]">
                          {isBn ? `${division.nameBn} বিভাগ` : `${division.nameEn} Division`}
                        </span>
                        <span className="text-[11px] font-semibold text-[#475569] tabular-nums">
                          ({fmtNum(totalInDiv - disabledInDivCount)}/{fmtNum(totalInDiv)}{' '}
                          {t('active', 'চালু')})
                        </span>
                        {disabledThanasInDivCount > 0 && (
                          <span className="px-1.5 py-0.5 rounded bg-red-100 text-red-800 text-[10px] font-bold tabular-nums">
                            {fmtNum(disabledThanasInDivCount)} {t('thanas off', 'থানা বন্ধ')}
                          </span>
                        )}
                      </button>

                      {canEdit && (
                        <button
                          type="button"
                          onClick={() =>
                            toggleDivisionDisabled(division.districts, !allDivDisabled)
                          }
                          className={`min-h-[34px] px-2.5 py-1 rounded-lg text-[11px] font-bold border cursor-pointer transition-colors shrink-0 ${
                            allDivDisabled
                              ? 'bg-emerald-50 hover:bg-emerald-100 border-emerald-200 text-emerald-900'
                              : 'bg-white hover:bg-red-50 border-[#C5CBD4] text-[#334155] hover:text-red-800 hover:border-red-200'
                          }`}
                        >
                          {allDivDisabled
                            ? t('Enable Division', 'বিভাগ চালু করুন')
                            : t('Disable Division', 'বিভাগ বন্ধ করুন')}
                        </button>
                      )}
                    </div>

                    {/* Districts inside Division */}
                    {isDivExpanded && (
                      <div className="divide-y divide-[#ECEEF2]">
                        {districts.map(
                          ({
                            district,
                            isDistDisabled,
                            distThanaDisabledCount,
                            visibleThanas,
                            autoExpandThanas,
                          }) => {
                            const isThanasOpen =
                              autoExpandThanas || Boolean(expandedDistricts[district.id]);

                            return (
                              <div
                                key={district.id}
                                className={isDistDisabled ? 'bg-red-50/40' : 'bg-white'}
                              >
                                <div className="px-3.5 py-2.5 flex items-center justify-between gap-2.5">
                                  <div className="min-w-0 flex-1">
                                    <div className="flex flex-wrap items-center gap-1.5">
                                      <span className="text-xs font-bold text-[#0F172A]">
                                        {isBn ? district.nameBn : district.nameEn}
                                      </span>
                                      <span className="text-[11px] text-[#64748B]">
                                        ({isBn ? district.nameEn : district.nameBn})
                                      </span>
                                      {isDistDisabled && (
                                        <span className="px-1.5 py-0.5 rounded bg-red-100 text-red-800 text-[10px] font-bold">
                                          {t('Orders Blocked', 'অর্ডার বন্ধ')}
                                        </span>
                                      )}
                                      {!isDistDisabled && distThanaDisabledCount > 0 && (
                                        <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-900 text-[10px] font-bold tabular-nums">
                                          {fmtNum(distThanaDisabledCount)}{' '}
                                          {t('thana off', 'থানা বন্ধ')}
                                        </span>
                                      )}
                                    </div>
                                  </div>

                                  <div className="flex items-center gap-2 shrink-0">
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setExpandedDistricts((prev) => ({
                                          ...prev,
                                          [district.id]: !isThanasOpen,
                                        }))
                                      }
                                      className="min-h-[36px] px-2.5 py-1 rounded-lg border border-[#DCE0E6] bg-[#F6F4EF] hover:bg-[#EFECE6] text-[11px] font-semibold text-[#334155] flex items-center gap-1 cursor-pointer tabular-nums"
                                    >
                                      <span>
                                        {t('Thanas', 'থানা')} ({fmtNum(district.thanas.length)})
                                      </span>
                                      {isThanasOpen ? (
                                        <ChevronUp className="w-3.5 h-3.5" />
                                      ) : (
                                        <ChevronDown className="w-3.5 h-3.5" />
                                      )}
                                    </button>

                                    <button
                                      type="button"
                                      disabled={!canEdit}
                                      onClick={() => toggleDistrictDisabled(district.id)}
                                      aria-pressed={!isDistDisabled}
                                      data-testid={`district-toggle-${district.id}`}
                                      className={`min-h-[36px] min-w-[78px] px-3 py-1.5 rounded-lg text-[11px] font-bold border cursor-pointer disabled:opacity-50 transition-colors ${
                                        isDistDisabled
                                          ? 'bg-red-700 hover:bg-red-800 border-red-800 text-white'
                                          : 'bg-emerald-50 hover:bg-emerald-100 border-emerald-200 text-emerald-900'
                                      }`}
                                    >
                                      {isDistDisabled ? t('Disabled', 'বন্ধ') : t('Active', 'চালু')}
                                    </button>
                                  </div>
                                </div>

                                {/* Expandable Thana/Upazila switches */}
                                {isThanasOpen && (
                                  <div className="px-3.5 pb-3 pt-1.5 bg-[#FAF8F4] border-t border-[#ECEEF2] space-y-2">
                                    {isDistDisabled && (
                                      <p className="text-[11px] font-semibold text-[#64748B]">
                                        {t(
                                          'All thanas in this district are blocked because the entire district is disabled. Re-enable the district to toggle individual thanas.',
                                          'সম্পূর্ণ জেলা বন্ধ থাকায় এই জেলার সব থানা স্বয়ংক্রিয়ভাবে বন্ধ রয়েছে। আলাদা থানা নিয়ন্ত্রণ করতে আগে জেলাটি চালু করুন।'
                                        )}
                                      </p>
                                    )}
                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                                      {(visibleThanas.length > 0
                                        ? visibleThanas
                                        : district.thanas
                                      ).map((thana) => {
                                        const tKey = makeThanaKey(district.id, thana.id);
                                        const isThanaSelfDisabled = disabledThanaSet.has(tKey);
                                        const effectiveBlocked =
                                          isDistDisabled || isThanaSelfDisabled;
                                        return (
                                          <div
                                            key={tKey}
                                            className={`rounded-lg border px-2.5 py-2 flex items-center justify-between gap-2 ${
                                              effectiveBlocked
                                                ? 'bg-red-50/70 border-red-200'
                                                : 'bg-white border-[#DCE0E6]'
                                            }`}
                                          >
                                            <div className="min-w-0">
                                              <p className="text-[11px] font-semibold text-[#0F172A] truncate">
                                                {isBn ? thana.nameBn : thana.nameEn}
                                              </p>
                                              <p className="text-[10px] text-[#64748B] truncate">
                                                {isBn ? thana.nameEn : thana.nameBn}
                                              </p>
                                            </div>
                                            <button
                                              type="button"
                                              disabled={!canEdit || isDistDisabled}
                                              onClick={() =>
                                                toggleThanaDisabled(district.id, thana.id)
                                              }
                                              data-testid={`thana-toggle-${district.id}-${thana.id}`}
                                              className={`min-h-[32px] px-2.5 py-1 rounded-md text-[10px] font-bold border shrink-0 cursor-pointer disabled:opacity-55 disabled:cursor-not-allowed transition-colors ${
                                                isDistDisabled
                                                  ? 'bg-slate-100 border-slate-300 text-slate-600'
                                                  : isThanaSelfDisabled
                                                  ? 'bg-red-700 hover:bg-red-800 border-red-800 text-white'
                                                  : 'bg-emerald-50 hover:bg-emerald-100 border-emerald-200 text-emerald-900'
                                              }`}
                                            >
                                              {isDistDisabled
                                                ? t('By District', 'জেলা বন্ধ')
                                                : isThanaSelfDisabled
                                                ? t('Disabled', 'বন্ধ')
                                                : t('Active', 'চালু')}
                                            </button>
                                          </div>
                                        );
                                      })}
                                    </div>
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
              }
            )}
          </div>
        )}
      </div>

      {/* Part C: Optional Custom Bilingual Notice */}
      <div className="rounded-xl border border-[#DCE0E6] bg-[#F6F4EF]/50 overflow-hidden">
        <button
          type="button"
          onClick={() => setNoticeOpen((v) => !v)}
          className="w-full px-3.5 py-2.5 flex items-center justify-between gap-2 text-left cursor-pointer hover:bg-[#F6F4EF] transition-colors"
        >
          <div className="flex items-center gap-2 text-xs font-bold text-[#0F172A]">
            <MessageSquareWarning className="w-4 h-4 text-[#475569] shrink-0" />
            <span>
              {t(
                'Custom Unavailable Notice for Customers (Optional)',
                'গ্রাহকের জন্য কাস্টম সার্ভিস বন্ধ বার্তা (ঐচ্ছিক)'
              )}
            </span>
          </div>
          {noticeOpen ? (
            <ChevronUp className="w-4 h-4 text-[#475569] shrink-0" />
          ) : (
            <ChevronDown className="w-4 h-4 text-[#475569] shrink-0" />
          )}
        </button>

        {noticeOpen && (
          <div className="px-3.5 pb-3.5 pt-2 border-t border-[#DCE0E6] grid grid-cols-1 sm:grid-cols-2 gap-3 bg-white">
            <div className="space-y-1">
              <div className="flex items-center justify-between text-[11px] font-semibold text-[#334155]">
                <label htmlFor="disabled-area-notice-en">
                  {t('English Notice', 'ইংরেজি বার্তা')}
                </label>
                <span className="text-[#64748B] tabular-nums">
                  {effective.disabledAreaNoticeEn.length}/{MAX_DISABLED_AREA_NOTICE_LENGTH}
                </span>
              </div>
              <textarea
                id="disabled-area-notice-en"
                rows={2}
                disabled={!canEdit}
                maxLength={MAX_DISABLED_AREA_NOTICE_LENGTH}
                value={disabledAreaNoticeEn ?? ''}
                onChange={(e) =>
                  emitChange({ disabledAreaNoticeEn: e.target.value })
                }
                placeholder="e.g. Service is temporarily unavailable in this area. Please select another location."
                className="w-full rounded-xl border border-[#C5CBD4] bg-[#FCFBF8] px-3 py-2 text-xs text-[#0F172A] placeholder:text-[#94A3B8] focus:outline-none focus:border-[#1E293B] disabled:opacity-60"
              />
            </div>

            <div className="space-y-1">
              <div className="flex items-center justify-between text-[11px] font-semibold text-[#334155]">
                <label htmlFor="disabled-area-notice-bn">
                  {t('Bangla Notice', 'বাংলা বার্তা')}
                </label>
                <span className="text-[#64748B] tabular-nums">
                  {effective.disabledAreaNoticeBn.length}/{MAX_DISABLED_AREA_NOTICE_LENGTH}
                </span>
              </div>
              <textarea
                id="disabled-area-notice-bn"
                rows={2}
                disabled={!canEdit}
                maxLength={MAX_DISABLED_AREA_NOTICE_LENGTH}
                value={disabledAreaNoticeBn ?? ''}
                onChange={(e) =>
                  emitChange({ disabledAreaNoticeBn: e.target.value })
                }
                placeholder="যেমন: এই এলাকায় বর্তমানে সার্ভিস সাময়িকভাবে বন্ধ আছে। অনুগ্রহ করে অন্য এলাকা নির্বাচন করুন।"
                className="w-full rounded-xl border border-[#C5CBD4] bg-[#FCFBF8] px-3 py-2 text-xs text-[#0F172A] placeholder:text-[#94A3B8] focus:outline-none focus:border-[#1E293B] disabled:opacity-60"
              />
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
