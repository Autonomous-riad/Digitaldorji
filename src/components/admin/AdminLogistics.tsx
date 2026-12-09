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
    <div className="space-y-6 w-full min-w-0">
      <div className="flex flex-col lg:flex-row items-start lg:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold font-serif-title text-purple-950 flex items-center gap-2">
            <Truck className="w-5 h-5 text-purple-900" />
            <span>{t('Pickups, Delivery & Zone Logistics', 'পিকআপ, ডেলিভারি ও জোন ব্যবস্থাপনা')}</span>
          </h1>
          <p className="text-xs text-purple-950/70 mt-1">
            {t(
              'Coordinate Sample & Fabric pickups, dispatch local riders or nationwide couriers, and configure coverage zones, fees, and turnaround rules.',
              'স্যাম্পল ও কাপড় পিকআপ, লোকাল রাইডার ও কুরিয়ার ডিসপ্যাচ এবং ডেলিভারি জোন, চার্জ ও সময়সূচি এক জায়গা থেকে পরিচালনা করুন।'
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center bg-cream-200 p-1 rounded-xl border border-cream-300 text-xs shrink-0 shadow-2xs gap-1">
          <button
            type="button"
            onClick={() => handleSelectTab('pickups')}
            className={`px-3.5 py-1.5 rounded-lg font-semibold flex items-center gap-1.5 cursor-pointer transition-all whitespace-nowrap shrink-0 ${
              activeTab === 'pickups'
                ? 'bg-purple-950 text-cream-50 shadow-xs'
                : 'text-purple-900/80 hover:text-purple-950'
            }`}
          >
            <Truck className="w-3.5 h-3.5" />
            <span>{t('Sample & Fabric Pickups', 'স্যাম্পল ও কাপড় পিকআপ')}</span>
          </button>

          <button
            type="button"
            onClick={() => handleSelectTab('delivery')}
            className={`px-3.5 py-1.5 rounded-lg font-semibold flex items-center gap-1.5 cursor-pointer transition-all whitespace-nowrap shrink-0 ${
              activeTab === 'delivery'
                ? 'bg-purple-950 text-cream-50 shadow-xs'
                : 'text-purple-900/80 hover:text-purple-950'
            }`}
          >
            <PackageCheck className="w-3.5 h-3.5" />
            <span>{t('Courier & Delivery', 'কুরিয়ার ও ডেলিভারি')}</span>
          </button>

          {canViewLocationSettings && (
            <button
              type="button"
              onClick={() => handleSelectTab('zones')}
              className={`px-3.5 py-1.5 rounded-lg font-semibold flex items-center gap-1.5 cursor-pointer transition-all whitespace-nowrap shrink-0 ${
                activeTab === 'zones'
                  ? 'bg-purple-950 text-cream-50 shadow-xs'
                  : 'text-purple-900/80 hover:text-purple-950'
              }`}
            >
              <MapPin className="w-3.5 h-3.5" />
              <span>{t('Locations, Zones & Fees', 'লোকেশন, জোন ও চার্জ')}</span>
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
