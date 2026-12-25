import React from 'react';
import { useRouter } from '../../context/RouterContext';
import { useAuth } from '../../context/AuthContext';
import { useTailor } from '../../context/TailorContext';
import { canAccessRoute } from '../../utils/permissions';
import { ShoppingBag, Scissors, Truck, Users, MessageSquare } from 'lucide-react';

export const AdminOrdersHubBar: React.FC = () => {
  const { currentPath, navigate } = useRouter();
  const { user } = useAuth();
  const { t } = useTailor();

  const basePath = currentPath.split('?')[0];
  const isStaffPortal = basePath.startsWith('/staff');

  // Staff Portal now provides direct sidebar/menu navigation for Orders, Workshop & Customers
  if (isStaffPortal) return null;

  const tabs = [
        {
          id: 'orders',
          path: '/admin/orders',
          matchPaths: ['/admin/orders'],
          icon: ShoppingBag,
          labelEn: 'All Orders',
          labelBn: 'সকল অর্ডার'
        },
        {
          id: 'workshop',
          path: '/admin/production',
          matchPaths: ['/admin/production'],
          icon: Scissors,
          labelEn: 'Workshop',
          labelBn: 'সেলাই ওয়ার্কশপ'
        },
        {
          id: 'logistics',
          path: '/admin/logistics',
          matchPaths: ['/admin/logistics', '/admin/pickups', '/admin/delivery'],
          icon: Truck,
          labelEn: 'Pickups & Delivery',
          labelBn: 'পিকআপ ও ডেলিভারি'
        },
        {
          id: 'alterations',
          path: '/admin/alterations',
          matchPaths: ['/admin/alterations'],
          icon: Scissors,
          labelEn: 'Alterations',
          labelBn: 'অলটারেশন'
        },
        {
          id: 'customers',
          path: '/admin/customers',
          matchPaths: ['/admin/customers', '/admin/measurements'],
          icon: Users,
          labelEn: 'Customers & Sizing',
          labelBn: 'গ্রাহক ও মাপ'
        },
        {
          id: 'inquiries',
          path: '/admin/inquiries',
          matchPaths: ['/admin/inquiries'],
          icon: MessageSquare,
          labelEn: 'Inquiries',
          labelBn: 'গ্রাহকের বার্তা'
        }
      ].filter((tab) => canAccessRoute(user, tab.path));

  if (tabs.length <= 1) return null;

  return (
    <div
      role="tablist"
      aria-label={t('Orders & Customers Navigation', 'অর্ডার ও গ্রাহক নেভিগেশন')}
      className="flex items-center gap-1 lg:gap-1.5 overflow-x-auto no-scrollbar bg-[#FCFBF8] p-1.5 lg:p-1 rounded-2xl lg:rounded-xl border border-[#DCE0E6]"
    >
      {tabs.map((tab) => {
        const Icon = tab.icon;
        const active = tab.matchPaths.some(
          (p) => basePath === p || basePath.startsWith(`${p}/`)
        );
        return (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => navigate(tab.path)}
            className={`min-h-[42px] lg:min-h-[36px] px-3.5 lg:px-4 py-2 lg:py-1.5 rounded-xl lg:rounded-lg text-xs lg:text-[13.5px] font-semibold flex items-center justify-center gap-1.5 lg:gap-2 whitespace-nowrap shrink-0 flex-1 sm:flex-initial cursor-pointer transition-colors ${
              active
                ? 'bg-[#1E293B] text-[#FCFBF8]'
                : 'text-[#334155] hover:text-[#0F172A] hover:bg-[#EFECE6]'
            }`}
          >
            <Icon className="w-3.5 h-3.5 lg:w-4 lg:h-4 shrink-0" />
            <span>{t(tab.labelEn, tab.labelBn)}</span>
          </button>
        );
      })}
    </div>
  );
};
