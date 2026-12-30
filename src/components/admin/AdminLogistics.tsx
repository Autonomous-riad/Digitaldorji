import React, { useCallback, useEffect, useState } from 'react';
import { useRouter } from '../../context/RouterContext';
import { useAuth } from '../../context/AuthContext';
import { useTailor } from '../../context/TailorContext';
import { hasPermission } from '../../utils/permissions';
import { adminApi, ADMIN_COUNTS_CHANGED_EVENT } from '../../services/api';
import { safeFormatCount } from '../../utils/currency';
import { AdminPickups } from './AdminPickups';
import { AdminDelivery } from './AdminDelivery';
import { AdminOrdersHubBar } from './AdminOrdersHubBar';
import { Truck, PackageCheck, Users, AlertTriangle } from 'lucide-react';

type LogisticsTab = 'pickups' | 'delivery';

export const AdminLogistics: React.FC = () => {
  const { user } = useAuth();
  const { lang, t } = useTailor();
  const { currentPath, search, navigate } = useRouter();
  const canViewLocationSettings = hasPermission(user, 'settings', 'view');
  const isBn = lang === 'bn';
  const fmtNum = (val: number | string | null | undefined) => safeFormatCount(val, isBn);

  const [pendingPickupCount, setPendingPickupCount] = useState<number | null>(null);
  const [pendingDeliveryCount, setPendingDeliveryCount] = useState<number | null>(null);
  const [riderWorkload, setRiderWorkload] = useState<
    Array<{
      id: string;
      name: string;
      role: string;
      pickups: number;
      deliveries: number;
      alterations: number;
      totalActive: number;
      overloaded: boolean;
    }>
  >([]);

  const resolveTabFromLocation = (path: string, searchQuery: string): LogisticsTab => {
    const base = path.split('?')[0];
    if (base === '/admin/delivery') return 'delivery';
    if (base === '/admin/pickups') return 'pickups';
    const rawQuery = searchQuery || (path.includes('?') ? '?' + path.split('?')[1] : '');
    const tab = new URLSearchParams(rawQuery).get('tab');
    if (tab === 'delivery') return 'delivery';
    return 'pickups';
  };

  const [activeTab, setActiveTab] = useState<LogisticsTab>(() =>
    resolveTabFromLocation(currentPath, search)
  );

  useEffect(() => {
    const rawQuery = search || (currentPath.includes('?') ? '?' + currentPath.split('?')[1] : '');
    const tab = new URLSearchParams(rawQuery).get('tab');
    if ((tab === 'zones' || tab === 'settings' || tab === 'locations' || tab === 'fees') && canViewLocationSettings) {
      navigate('/admin/settings?tab=zones', { replace: true });
      return;
    }
    setActiveTab(resolveTabFromLocation(currentPath, search));
  }, [currentPath, search, canViewLocationSettings, navigate]);

  // Preload canonical queue counts for Pickups & Delivery tabs + rider workload, and refresh live on mutations
  useEffect(() => {
    let active = true;
    const loadSummary = () => {
      Promise.all([
        adminApi.getCounts().catch(() => null),
        adminApi.getDelivery().catch(() => null),
      ]).then(([countsRes, deliveryRes]) => {
        if (!active) return;
        if (countsRes?.counts) {
          setPendingPickupCount(Number(countsRes.counts.pendingPickupsCount) || 0);
          setPendingDeliveryCount(Number(countsRes.counts.activeDeliveryCount) || 0);
        }
        if (deliveryRes && Array.isArray(deliveryRes.riderWorkload)) {
          setRiderWorkload(
            deliveryRes.riderWorkload.map((r: any, idx: number) => {
              const total = Number(r.totalActive ?? r.total ?? 0) || 0;
              return {
                id: r.id || `rider-${idx}-${r.name || 'unknown'}`,
                name: r.name || 'Rider',
                role: r.role || 'Delivery Rider',
                pickups: Number(r.pickups) || 0,
                deliveries: Number(r.deliveries) || 0,
                alterations: Number(r.alterations) || 0,
                totalActive: total,
                overloaded: Boolean(r.overloaded ?? total >= 5),
              };
            })
          );
        }
      });
    };

    loadSummary();
    let timer: ReturnType<typeof setTimeout> | null = null;
    const scheduleRefresh = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(loadSummary, 150);
    };
    window.addEventListener(ADMIN_COUNTS_CHANGED_EVENT, scheduleRefresh);
    window.addEventListener('digitaldorji:order_updated', scheduleRefresh);
    return () => {
      active = false;
      if (timer) clearTimeout(timer);
      window.removeEventListener(ADMIN_COUNTS_CHANGED_EVENT, scheduleRefresh);
      window.removeEventListener('digitaldorji:order_updated', scheduleRefresh);
    };
  }, []);

  const handlePickupCountChange = useCallback((count: number) => {
    setPendingPickupCount(count);
  }, []);

  const handleDeliveryCountChange = useCallback((count: number) => {
    setPendingDeliveryCount(count);
  }, []);

  const handleSelectTab = (tab: LogisticsTab) => {
    setActiveTab(tab);
    navigate(`/admin/logistics?tab=${tab}`, { replace: true, scroll: false });
  };

  return (
    <div className="space-y-5 sm:space-y-6 w-full min-w-0">
      <AdminOrdersHubBar />
      <div className="flex flex-col lg:flex-row items-start lg:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold font-serif-title text-[#0F172A] flex items-center gap-2">
            <Truck className="w-5 h-5 text-[#1E293B]" />
            <span>{t('Pickups & Delivery', 'পিকআপ ও ডেলিভারি')}</span>
          </h1>
          <p className="text-xs text-[#475569] mt-1">
            {t(
              'Manage fabric pickups and dispatch finished orders via local riders or courier.',
              'কাপড় পিকআপ এবং প্রস্তুত পোশাক রাইডার বা কুরিয়ারে ডেলিভারি পাঠান।'
            )}
          </p>
        </div>

        <div className="flex items-center overflow-x-auto no-scrollbar bg-[#EFECE6] p-1 rounded-xl border border-[#DCE0E6] text-xs shrink-0 gap-1 w-full lg:w-auto">
          <button
            type="button"
            onClick={() => handleSelectTab('pickups')}
            className={`min-h-[44px] px-3.5 py-2 rounded-lg font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap shrink-0 flex-1 lg:flex-initial tabular-nums ${
              activeTab === 'pickups'
                ? 'bg-[#1E293B] text-[#FCFBF8]'
                : 'text-[#334155] hover:text-[#0F172A]'
            }`}
          >
            <Truck className="w-3.5 h-3.5 shrink-0" />
            <span>{t('Pickups', 'কাপড় পিকআপ')}</span>
            {pendingPickupCount !== null && (
              <span
                className={`px-1.5 py-0.5 rounded text-[11px] font-mono font-bold leading-none ${
                  activeTab === 'pickups'
                    ? 'bg-[#FCFBF8]/20 text-[#FCFBF8]'
                    : pendingPickupCount > 0
                    ? 'bg-[#1E293B] text-[#FCFBF8]'
                    : 'bg-[#DCE0E6] text-[#475569]'
                }`}
              >
                {fmtNum(pendingPickupCount)}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => handleSelectTab('delivery')}
            className={`min-h-[44px] px-3.5 py-2 rounded-lg font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap shrink-0 flex-1 lg:flex-initial tabular-nums ${
              activeTab === 'delivery'
                ? 'bg-[#1E293B] text-[#FCFBF8]'
                : 'text-[#334155] hover:text-[#0F172A]'
            }`}
          >
            <PackageCheck className="w-3.5 h-3.5 shrink-0" />
            <span>{t('Delivery', 'ডেলিভারি')}</span>
            {pendingDeliveryCount !== null && (
              <span
                className={`px-1.5 py-0.5 rounded text-[11px] font-mono font-bold leading-none ${
                  activeTab === 'delivery'
                    ? 'bg-[#FCFBF8]/20 text-[#FCFBF8]'
                    : pendingDeliveryCount > 0
                    ? 'bg-[#1E293B] text-[#FCFBF8]'
                    : 'bg-[#DCE0E6] text-[#475569]'
                }`}
              >
                {fmtNum(pendingDeliveryCount)}
              </span>
            )}
          </button>
        </div>
      </div>

      {riderWorkload.length > 0 && (
        <div className="bg-[#FCFBF8] border border-[#DCE0E6] rounded-2xl p-3.5 sm:p-4 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-xs font-bold uppercase tracking-wider text-[#334155] flex items-center gap-1.5">
              <Users className="w-3.5 h-3.5 text-[#1E293B]" />
              <span>{t('Rider Workload', 'রাইডার কাজের চাপ')}</span>
            </h2>
            <span className="text-[11px] text-[#64748B]">
              {t('Live active pickups, deliveries & alteration trips', 'সক্রিয় পিকআপ, ডেলিভারি ও অল্টারেশন ট্রিপ')}
            </span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
            {riderWorkload.map((rider) => (
              <div
                key={rider.id}
                className={`rounded-xl border px-3 py-2.5 flex items-center justify-between gap-2 ${
                  rider.overloaded
                    ? 'bg-amber-50/70 border-amber-300 text-[#0F172A]'
                    : 'bg-[#F6F4EF] border-[#DCE0E6] text-[#0F172A]'
                }`}
              >
                <div className="min-w-0">
                  <div className="text-xs font-bold truncate flex items-center gap-1.5">
                    <span className="truncate">{rider.name}</span>
                    {rider.overloaded && (
                      <AlertTriangle
                        className="w-3.5 h-3.5 text-amber-600 shrink-0"
                        aria-label={t('High workload', 'অতিরিক্ত কাজের চাপ')}
                      />
                    )}
                  </div>
                  <div className="text-[11px] text-[#475569] mt-0.5 tabular-nums flex flex-wrap items-center gap-x-2">
                    <span>
                      {t('Pickups', 'পিকআপ')}: <strong className="text-[#0F172A]">{fmtNum(rider.pickups)}</strong>
                    </span>
                    <span>
                      {t('Deliv.', 'ডেলিভারি')}: <strong className="text-[#0F172A]">{fmtNum(rider.deliveries)}</strong>
                    </span>
                    {rider.alterations > 0 && (
                      <span>
                        {t('Alt.', 'অল্টার')}: <strong className="text-[#0F172A]">{fmtNum(rider.alterations)}</strong>
                      </span>
                    )}
                  </div>
                </div>
                <div
                  className={`px-2.5 py-1 rounded-lg text-xs font-mono font-bold tabular-nums shrink-0 ${
                    rider.overloaded
                      ? 'bg-amber-600 text-white'
                      : rider.totalActive > 0
                      ? 'bg-[#1E293B] text-[#FCFBF8]'
                      : 'bg-[#E4E1DA] text-[#475569]'
                  }`}
                >
                  {fmtNum(rider.totalActive)}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {activeTab === 'pickups' && (
        <AdminPickups embedded onActiveCountChange={handlePickupCountChange} />
      )}
      {activeTab === 'delivery' && (
        <AdminDelivery embedded onActiveCountChange={handleDeliveryCountChange} />
      )}
    </div>
  );
};
