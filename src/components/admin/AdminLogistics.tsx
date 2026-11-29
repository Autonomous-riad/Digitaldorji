import React, { useEffect, useState } from 'react';
import { useRouter } from '../../context/RouterContext';
import { useTailor } from '../../context/TailorContext';
import { AdminPickups } from './AdminPickups';
import { AdminDelivery } from './AdminDelivery';
import { Truck, PackageCheck } from 'lucide-react';

export const AdminLogistics: React.FC = () => {
  const { t } = useTailor();
  const { currentPath } = useRouter();

  const resolveTabFromPath = (path: string): 'pickups' | 'delivery' => {
    const [base, query] = path.split('?');
    if (base === '/admin/delivery') return 'delivery';
    if (base === '/admin/pickups') return 'pickups';
    const params = new URLSearchParams(query || '');
    return params.get('tab') === 'delivery' ? 'delivery' : 'pickups';
  };

  const [activeTab, setActiveTab] = useState<'pickups' | 'delivery'>(() =>
    resolveTabFromPath(currentPath)
  );

  useEffect(() => {
    setActiveTab(resolveTabFromPath(currentPath));
  }, [currentPath]);

  return (
    <div className="space-y-6 w-full min-w-0">
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold font-serif-title text-purple-950 flex items-center gap-2">
            <Truck className="w-5 h-5 text-purple-900" />
            <span>{t('Pickups & Delivery Logistics', 'পিকআপ ও ডেলিভারি ব্যবস্থাপনা')}</span>
          </h1>
          <p className="text-xs text-purple-950/70 mt-1">
            {t(
              'Manage 3km Oxygen doorstep fabric collection and local rider or nationwide courier dispatches from one unified hub.',
              'অক্সিজেন ৩ কি.মি. এলাকা থেকে কাপড় সংগ্রহ এবং লোকাল রাইডার ও সারাদেশের কুরিয়ার ডিসপ্যাচ এক জায়গা থেকে পরিচালনা করুন।'
            )}
          </p>
        </div>

        <div className="flex items-center bg-cream-200 p-1 rounded-xl border border-cream-300 text-xs shrink-0 shadow-2xs">
          <button
            type="button"
            onClick={() => setActiveTab('pickups')}
            className={`px-3.5 py-1.5 rounded-lg font-semibold flex items-center gap-1.5 cursor-pointer transition-all ${
              activeTab === 'pickups'
                ? 'bg-purple-950 text-cream-50 shadow-xs'
                : 'text-purple-900/80 hover:text-purple-950'
            }`}
          >
            <Truck className="w-3.5 h-3.5" />
            <span>{t('3km Fabric Pickups', '৩ কি.মি. কাপড় পিকআপ')}</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('delivery')}
            className={`px-3.5 py-1.5 rounded-lg font-semibold flex items-center gap-1.5 cursor-pointer transition-all ${
              activeTab === 'delivery'
                ? 'bg-purple-950 text-cream-50 shadow-xs'
                : 'text-purple-900/80 hover:text-purple-950'
            }`}
          >
            <PackageCheck className="w-3.5 h-3.5" />
            <span>{t('Courier & Delivery', 'কুরিয়ার ও ডেলিভারি')}</span>
          </button>
        </div>
      </div>

      {activeTab === 'pickups' ? <AdminPickups embedded /> : <AdminDelivery embedded />}
    </div>
  );
};
