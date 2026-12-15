import React, { useEffect, useState } from 'react';
import { useRouter } from '../../context/RouterContext';
import { useAuth } from '../../context/AuthContext';
import { useTailor } from '../../context/TailorContext';
import { hasPermission } from '../../utils/permissions';
import { AdminPickups } from './AdminPickups';
import { AdminDelivery } from './AdminDelivery';
import { AdminLocationsZonesSettings } from './AdminLocationsZonesSettings';
import { Truck, PackageCheck, MapPin } from 'lucide-react';

type LogisticsTab = 'pickups' | 'delivery' | 'zones';

export const AdminLogistics: React.FC = () => {
  const { user } = useAuth();
  const { t } = useTailor();
  const { currentPath, search, navigate } = useRouter();
  const canViewLocationSettings = hasPermission(user, 'settings', 'view');

  const resolveTabFromLocation = (path: string, searchQuery: string): LogisticsTab => {
    const base = path.split('?')[0];
    if (base === '/admin/delivery') return 'delivery';
    if (base === '/admin/pickups') return 'pickups';
    const rawQuery = searchQuery || (path.includes('?') ? '?' + path.split('?')[1] : '');
    const tab = new URLSearchParams(rawQuery).get('tab');
    if (tab === 'delivery') return 'delivery';
    if ((tab === 'zones' || tab === 'settings' || tab === 'locations' || tab === 'fees') && canViewLocationSettings) {
      return 'zones';
    }
    return 'pickups';
  };

  const [activeTab, setActiveTab] = useState<LogisticsTab>(() =>
    resolveTabFromLocation(currentPath, search)
  );

  useEffect(() => {
    setActiveTab(resolveTabFromLocation(currentPath, search));
  }, [currentPath, search, canViewLocationSettings]);

  const handleSelectTab = (tab: LogisticsTab) => {
    setActiveTab(tab);
    navigate(`/admin/logistics?tab=${tab}`, { replace: true, scroll: false });
  };

  return (
    <div className="space-y-5 sm:space-y-6 w-full min-w-0">
      <div className="flex flex-col lg:flex-row items-start lg:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold font-serif-title text-[#0F172A] flex items-center gap-2">
            <Truck className="w-5 h-5 text-[#1E293B]" />
            <span>{t('Pickups, Delivery & Zones', 'পিকআপ, ডেলিভারি ও জোন ব্যবস্থাপনা')}</span>
          </h1>
          <p className="text-xs text-[#475569] mt-1">
            {t(
              'Manage sample and fabric pickups, dispatch riders or couriers, and configure coverage zones and delivery fees.',
              'স্যাম্পল ও কাপড় পিকআপ, রাইডার ও কুরিয়ার ডিসপ্যাচ এবং ডেলিভারি জোন ও চার্জ এক জায়গা থেকে পরিচালনা করুন।'
            )}
          </p>
        </div>

        <div className="flex items-center overflow-x-auto no-scrollbar bg-[#EFECE6] p-1 rounded-xl border border-[#DCE0E6] text-xs shrink-0 gap-1 w-full lg:w-auto">
          <button
            type="button"
            onClick={() => handleSelectTab('pickups')}
            className={`min-h-[40px] px-3.5 py-1.5 rounded-lg font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap shrink-0 flex-1 lg:flex-initial ${
              activeTab === 'pickups'
                ? 'bg-[#1E293B] text-[#FCFBF8]'
                : 'text-[#334155] hover:text-[#0F172A]'
            }`}
          >
            <Truck className="w-3.5 h-3.5" />
            <span>{t('Pickups', 'কাপড় পিকআপ')}</span>
          </button>

          <button
            type="button"
            onClick={() => handleSelectTab('delivery')}
            className={`min-h-[40px] px-3.5 py-1.5 rounded-lg font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap shrink-0 flex-1 lg:flex-initial ${
              activeTab === 'delivery'
                ? 'bg-[#1E293B] text-[#FCFBF8]'
                : 'text-[#334155] hover:text-[#0F172A]'
            }`}
          >
            <PackageCheck className="w-3.5 h-3.5" />
            <span>{t('Delivery', 'ডেলিভারি')}</span>
          </button>

          {canViewLocationSettings && (
            <button
              type="button"
              onClick={() => handleSelectTab('zones')}
              className={`min-h-[40px] px-3.5 py-1.5 rounded-lg font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap shrink-0 flex-1 lg:flex-initial ${
                activeTab === 'zones'
                  ? 'bg-[#1E293B] text-[#FCFBF8]'
                  : 'text-[#334155] hover:text-[#0F172A]'
              }`}
            >
              <MapPin className="w-3.5 h-3.5" />
              <span>{t('Zones & Fees', 'জোন ও চার্জ')}</span>
            </button>
          )}
        </div>
      </div>

      {activeTab === 'pickups' && <AdminPickups embedded />}
      {activeTab === 'delivery' && <AdminDelivery embedded />}
      {activeTab === 'zones' && canViewLocationSettings && <AdminLocationsZonesSettings />}
    </div>
  );
};
