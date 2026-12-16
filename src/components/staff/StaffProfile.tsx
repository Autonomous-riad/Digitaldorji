import React from 'react';
import { useAuth } from '../../context/AuthContext';
import { useTailor } from '../../context/TailorContext';
import { getStaffRoleTier, hasPermission, isDeliveryStaffUser } from '../../utils/permissions';
import {
  UserCircle,
  Mail,
  Phone,
  ShieldCheck,
  Truck,
  CheckCircle2,
  XCircle,
  Briefcase,
} from 'lucide-react';

export const StaffProfile: React.FC = () => {
  const { user } = useAuth();
  const { t } = useTailor();

  const roleTier = getStaffRoleTier(user);
  const isDelivery = isDeliveryStaffUser(user);

  const roleLabel =
    roleTier === 'manager'
      ? t('Manager', 'ম্যানেজার')
      : isDelivery
      ? t('Delivery & Pickup Staff', 'ডেলিভারি ও পিকআপ স্টাফ')
      : roleTier === 'viewer'
      ? t('View-Only Staff', 'ভিউ-অনলি স্টাফ')
      : t('Workshop Staff', 'ওয়ার্কশপ স্টাফ');

  const permissionChecklist = [
    {
      label: t('Pickups & Local Delivery', 'পিকআপ ও লোকাল ডেলিভারি'),
      granted: isDelivery || hasPermission(user, 'orders', 'view'),
      editGranted: hasPermission(user, 'orders', 'edit'),
    },
    {
      label: t('Orders & Tailoring Workshop', 'অর্ডার ও সেলাই ওয়ার্কশপ'),
      granted: !isDelivery && hasPermission(user, 'orders', 'view'),
      editGranted: !isDelivery && hasPermission(user, 'orders', 'edit'),
    },
    {
      label: t('Custom Tailoring & Fabrics', 'কাস্টম সেলাই ও কাপড়'),
      granted: !isDelivery && hasPermission(user, 'catalog', 'view'),
      editGranted: !isDelivery && hasPermission(user, 'catalog', 'edit'),
    },
    {
      label: t('Ready-Made Stock & Coupons', 'রেডিমেড স্টক ও কুপন'),
      granted: !isDelivery && hasPermission(user, 'readyMade', 'view'),
      editGranted: !isDelivery && hasPermission(user, 'readyMade', 'edit'),
    },
    {
      label: t('Customers & Measurements', 'গ্রাহক ও মাপের তালিকা'),
      granted: !isDelivery && hasPermission(user, 'customers', 'view'),
      editGranted: !isDelivery && hasPermission(user, 'customers', 'edit'),
    },
  ];

  return (
    <div className="max-w-3xl space-y-5">
      <div>
        <h1 className="text-xl sm:text-2xl font-bold text-[#0F172A] font-serif-title tracking-tight">
          {t('My Profile', 'আমার প্রোফাইল')}
        </h1>
        <p className="text-xs text-[#475569] mt-0.5">
          {t('Your staff account details and assigned workspace access.', 'আপনার স্টাফ অ্যাকাউন্ট ও নির্ধারিত কাজের অনুমতি।')}
        </p>
      </div>

      {/* Staff Identity Card */}
      <div className="bg-[#FCFBF8] rounded-2xl border border-[#DCE0E6] p-5 sm:p-6 flex flex-col sm:flex-row items-start sm:items-center gap-4">
        <div className="w-14 h-14 rounded-2xl bg-[#1E293B] text-[#FCFBF8] flex items-center justify-center shrink-0">
          {isDelivery ? <Truck className="w-7 h-7" /> : <UserCircle className="w-8 h-8" />}
        </div>

        <div className="space-y-1.5 flex-1 min-w-0">
          <div className="flex items-center flex-wrap gap-x-2 gap-y-0.5">
            <h2 className="text-lg font-bold text-[#0F172A] font-serif-title">{user?.name}</h2>
            <span className="text-[#94A3B8]" aria-hidden="true">·</span>
            <span className="text-xs font-semibold text-[#1E293B]">{roleLabel}</span>
          </div>

          <p className="text-xs text-[#475569] flex items-center gap-1.5">
            <Briefcase className="w-3.5 h-3.5 text-[#64748B] shrink-0" />
            <span>{user?.title || t('Atelier Team Member', 'ওয়ার্কশপ টিম সদস্য')}</span>
          </p>

          <div className="flex items-center gap-x-4 gap-y-1 text-xs text-[#475569] pt-0.5 flex-wrap">
            <span className="inline-flex items-center gap-1.5 font-mono">
              <Mail className="w-3.5 h-3.5 text-[#64748B]" />
              {user?.email}
            </span>
            {user?.phone && (
              <span className="inline-flex items-center gap-1.5 font-mono tabular-nums">
                <Phone className="w-3.5 h-3.5 text-[#64748B]" />
                {user.phone}
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Assigned Access Checklist */}
      <div className="bg-[#FCFBF8] rounded-2xl border border-[#DCE0E6] overflow-hidden">
        <div className="px-5 py-4 border-b border-[#DCE0E6] flex items-start gap-2.5">
          <ShieldCheck className="w-5 h-5 text-[#1E293B] shrink-0 mt-0.5" />
          <div>
            <h2 className="text-sm font-bold text-[#0F172A]">
              {t('What You Can Access', 'আপনার কাজের অনুমতি')}
            </h2>
            <p className="text-xs text-[#475569] mt-0.5">
              {t(
                'Managed by the shop owner. Accounts, team settings, and shop configuration are owner-only.',
                'দোকানের মালিক দ্বারা নিয়ন্ত্রিত। হিসাব-নিকাশ, টিম ম্যানেজমেন্ট ও দোকান সেটিংস শুধুমাত্র মালিকের জন্য সংরক্ষিত।'
              )}
            </p>
          </div>
        </div>

        <div className="divide-y divide-[#DCE0E6]">
          {permissionChecklist.map((item) => (
            <div
              key={item.label}
              className="px-5 py-3.5 flex items-center justify-between gap-3 text-xs"
            >
              <span className="font-semibold text-[#0F172A]">{item.label}</span>
              <div className="shrink-0">
                {item.granted ? (
                  <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-800">
                    <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
                    <span>{item.editGranted ? t('View & Update', 'দেখা ও আপডেট') : t('View Only', 'শুধু দেখা')}</span>
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 font-medium text-[#64748B]">
                    <XCircle className="w-4 h-4 text-[#94A3B8] shrink-0" />
                    <span>{t('Not Assigned', 'অনুমতি নেই')}</span>
                  </span>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
