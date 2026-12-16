import React from 'react';
import { useRouter } from '../../context/RouterContext';
import { useAuth } from '../../context/AuthContext';
import { useTailor } from '../../context/TailorContext';
import { canAccessRoute, canAccessStaffRoute, isDeliveryStaffUser } from '../../utils/permissions';
import { ShoppingBag, Scissors, Truck, Users } from 'lucide-react';

export const AdminOrdersHubBar: React.FC = () => {
  const { currentPath, navigate } = useRouter();
  const { user } = useAuth();
  const { t } = useTailor();

  const basePath = currentPath.split('?')[0];
  const isStaffPortal = basePath.startsWith('/staff');

  // Delivery riders use the dedicated Pickups & Delivery hub instead of the Orders/Workshop switcher
  if (isStaffPortal && isDeliveryStaffUser(user)) return null;

  const tabs = isStaffPortal
    ? [
        {
          id: 'orders',
          path: '/staff/orders',
          matchPaths: ['/staff/orders'],
          icon: ShoppingBag,
          labelEn: 'All Orders',
          labelBn: 'সকল অর্ডার'
        },
        {
          id: 'workshop',
          path: '/staff/production',
          matchPaths: ['/staff/production'],
          icon: Scissors,
          labelEn: 'Tailoring Workshop',
          labelBn: 'সেলাই ওয়ার্কশপ'
        },
        {
          id: 'customers',
          path: '/staff/customers',
          matchPaths: ['/staff/customers'],
          icon: Users,
          labelEn: 'Customers & Sizing',
          labelBn: 'গ্রাহক ও মাপ'
        }
      ].filter((tab) => canAccessStaffRoute(user, tab.path))
    : [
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
          id: 'customers',
          path: '/admin/customers',
          matchPaths: ['/admin/customers', '/admin/measurements'],
          icon: Users,
          labelEn: 'Customers & Sizing',
          labelBn: 'গ্রাহক ও মাপ'
        }
      ].filter((tab) => canAccessRoute(user, tab.path));

  if (tabs.length <= 1) return null;

  return (
    <div
      role="tablist"
      aria-label={t('Orders & Customers Navigation', 'অর্ডার ও গ্রাহক নেভিগেশন')}
      className="flex items-center gap-1 overflow-x-auto no-scrollbar bg-[#FCFBF8] p-1.5 rounded-2xl border border-[#DCE0E6]"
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
            className={`min-h-[42px] px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 flex-1 sm:flex-initial cursor-pointer transition-colors ${
              active
                ? 'bg-[#1E293B] text-[#FCFBF8]'
                : 'text-[#334155] hover:text-[#0F172A] hover:bg-[#EFECE6]'
            }`}
          >
            <Icon className="w-3.5 h-3.5 shrink-0" />
            <span>{t(tab.labelEn, tab.labelBn)}</span>
          </button>
        );
      })}
    </div>
  );
};
