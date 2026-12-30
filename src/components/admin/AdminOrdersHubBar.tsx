import React, { useEffect, useState } from 'react';
import { useRouter } from '../../context/RouterContext';
import { useAuth } from '../../context/AuthContext';
import { useTailor } from '../../context/TailorContext';
import { canAccessRoute } from '../../utils/permissions';
import { adminApi, ADMIN_COUNTS_CHANGED_EVENT } from '../../services/api';
import { safeFormatCount } from '../../utils/currency';
import { ShoppingBag, Scissors, Truck, Wrench, Users, MessageSquare } from 'lucide-react';

interface HubCounts {
  allOrders: number;
  workshop: number;
  logistics: number;
  alterations: number;
  inquiries: number;
}

export const AdminOrdersHubBar: React.FC = () => {
  const { currentPath, navigate } = useRouter();
  const { user } = useAuth();
  const { lang, t } = useTailor();
  const isBn = lang === 'bn';
  const fmtNum = (val: number | string | null | undefined) => safeFormatCount(val, isBn);

  const basePath = currentPath.split('?')[0];
  const isStaffPortal = basePath.startsWith('/staff');

  const [counts, setCounts] = useState<HubCounts>({
    allOrders: 0,
    workshop: 0,
    logistics: 0,
    alterations: 0,
    inquiries: 0,
  });

  useEffect(() => {
    if (isStaffPortal || !user || user.role === 'customer') return;
    let active = true;

    const loadCounts = () => {
      adminApi
        .getCounts()
        .then((res: any) => {
          if (!active || !res?.counts) return;
          const c = res.counts;
          setCounts({
            allOrders: Number(c.allOrdersCount) || 0,
            workshop: Number(c.ordersInTailoringCount) || 0,
            logistics: Number(c.activeLogisticsCount) || 0,
            alterations: Number(c.pendingAlterationsCount) || 0,
            inquiries: Number(c.newInquiriesCount) || 0,
          });
        })
        .catch(() => {});
    };

    loadCounts();

    let timer: ReturnType<typeof setTimeout> | null = null;
    const handleRealtime = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(loadCounts, 150);
    };
    window.addEventListener(ADMIN_COUNTS_CHANGED_EVENT, handleRealtime);
    window.addEventListener('digitaldorji:order_updated', handleRealtime);
    return () => {
      active = false;
      if (timer) clearTimeout(timer);
      window.removeEventListener(ADMIN_COUNTS_CHANGED_EVENT, handleRealtime);
      window.removeEventListener('digitaldorji:order_updated', handleRealtime);
    };
  }, [isStaffPortal, user?.id, basePath]);

  // Staff Portal provides direct sidebar/menu navigation for Orders, Workshop & Customers
  if (isStaffPortal) return null;

  const tabs = [
    {
      id: 'orders',
      path: '/admin/orders',
      matchPaths: ['/admin/orders'],
      icon: ShoppingBag,
      labelEn: 'All Orders',
      labelBn: 'সকল অর্ডার',
      count: counts.allOrders,
    },
    {
      id: 'workshop',
      path: '/admin/production',
      matchPaths: ['/admin/production'],
      icon: Scissors,
      labelEn: 'Workshop',
      labelBn: 'ওয়ার্কশপ',
      count: counts.workshop,
    },
    {
      id: 'logistics',
      path: '/admin/logistics',
      matchPaths: ['/admin/logistics', '/admin/pickups', '/admin/delivery'],
      icon: Truck,
      labelEn: 'Pickups & Delivery',
      labelBn: 'পিকআপ ও ডেলিভারি',
      count: counts.logistics,
    },
    {
      id: 'alterations',
      path: '/admin/alterations',
      matchPaths: ['/admin/alterations'],
      icon: Wrench,
      labelEn: 'Alterations',
      labelBn: 'অলটারেশন',
      count: counts.alterations,
    },
    {
      id: 'customers',
      path: '/admin/customers',
      matchPaths: ['/admin/customers', '/admin/measurements'],
      icon: Users,
      labelEn: 'Customers & Sizing',
      labelBn: 'গ্রাহক ও মাপ',
      count: 0,
    },
    {
      id: 'inquiries',
      path: '/admin/inquiries',
      matchPaths: ['/admin/inquiries'],
      icon: MessageSquare,
      labelEn: 'Inquiries',
      labelBn: 'গ্রাহকের বার্তা',
      count: counts.inquiries,
    },
  ].filter((tab) => canAccessRoute(user, tab.path));

  if (tabs.length <= 1) return null;

  return (
    <div
      role="tablist"
      aria-label={t('Orders & Customers Navigation', 'অর্ডার ও গ্রাহক নেভিগেশন')}
      className="grid grid-cols-2 sm:grid-cols-3 lg:flex lg:flex-wrap lg:items-center gap-1.5 bg-[#FCFBF8] p-1.5 lg:p-1.5 rounded-2xl lg:rounded-xl border border-[#DCE0E6] w-full max-w-full"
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
            className={`min-h-[44px] lg:min-h-[38px] px-2.5 lg:px-3 py-2 lg:py-1.5 rounded-xl lg:rounded-lg text-xs lg:text-[13px] font-semibold flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors min-w-0 shrink-0 ${
              active
                ? 'bg-[#1E293B] text-[#FCFBF8]'
                : 'text-[#334155] hover:text-[#0F172A] hover:bg-[#EFECE6]'
            }`}
          >
            <Icon className="w-3.5 h-3.5 lg:w-4 lg:h-4 shrink-0" />
            <span className="truncate">{t(tab.labelEn, tab.labelBn)}</span>
            {tab.count > 0 && (
              <span
                className={`font-mono tabular-nums text-[11px] font-bold shrink-0 ${
                  active ? 'text-[#FCFBF8]/85' : 'text-[#92400E]'
                }`}
              >
                ({fmtNum(tab.count)})
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
};
