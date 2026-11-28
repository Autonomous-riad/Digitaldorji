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
  Briefcase
} from 'lucide-react';

export const StaffProfile: React.FC = () => {
  const { user } = useAuth();
  const { t } = useTailor();

  const roleTier = getStaffRoleTier(user);
  const isDelivery = isDeliveryStaffUser(user);

  const permissionChecklist = [
    {
      label: t('Local Pickups & Delivery Follow-up', 'লোকাল পিকআপ ও ডেলিভারি ফলো-আপ'),
      granted: hasPermission(user, 'orders', 'view'),
      editGranted: hasPermission(user, 'orders', 'edit')
    },
    {
      label: t('Orders & Tailoring Queue', 'অর্ডার ও দর্জিদের কাজের তালিকা'),
      granted: !isDelivery && hasPermission(user, 'orders', 'view'),
      editGranted: !isDelivery && hasPermission(user, 'orders', 'edit')
    },
    {
      label: t('Designs, Garments & Fabric Catalog', 'ডিজাইন ও কাপড়ের ক্যাটালগ'),
      granted: !isDelivery && hasPermission(user, 'catalog', 'view'),
      editGranted: !isDelivery && hasPermission(user, 'catalog', 'edit')
    },
    {
      label: t('Ready-Made Inventory & Stock', 'রেডিমেড স্টক ও ইনভেন্টরি'),
      granted: !isDelivery && hasPermission(user, 'readyMade', 'view'),
      editGranted: !isDelivery && hasPermission(user, 'readyMade', 'edit')
    },
    {
      label: t('Customer Directory', 'কাস্টমার তালিকা'),
      granted: !isDelivery && hasPermission(user, 'customers', 'view'),
      editGranted: !isDelivery && hasPermission(user, 'customers', 'edit')
    }
  ];

  return (
    <div className="max-w-3xl space-y-5">
      <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-2xs flex flex-col sm:flex-row items-start sm:items-center gap-4">
        <div className="w-16 h-16 rounded-2xl bg-[#115E59] text-white flex items-center justify-center shrink-0">
          {isDelivery ? <Truck className="w-8 h-8" /> : <UserCircle className="w-9 h-9" />}
        </div>

        <div className="space-y-1 flex-1">
          <div className="flex items-center gap-2 flex-wrap">
            <h1 className="text-xl font-bold text-slate-950 font-serif-title">{user?.name}</h1>
            <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-teal-50 text-teal-900 border border-teal-200">
              {isDelivery
                ? t('Delivery & Pickup Staff', 'ডেলিভারি ও পিকআপ স্টাফ')
                : roleTier === 'viewer'
                ? t('View-Only Staff', 'ভিউ-অনলি স্টাফ')
                : t('Workshop Staff', 'ওয়ার্কশপ স্টাফ')}
            </span>
          </div>

          <p className="text-xs font-medium text-slate-700 flex items-center gap-1.5">
            <Briefcase className="w-3.5 h-3.5 text-slate-400" />
            <span>{user?.title || t('Atelier Team Member', 'ওয়ার্কশপ স্টাফ সদস্য')}</span>
          </p>

          <div className="flex items-center gap-4 text-xs text-slate-500 pt-1 flex-wrap">
            <span className="inline-flex items-center gap-1.5 font-mono">
              <Mail className="w-3.5 h-3.5 text-slate-400" />
              {user?.email}
            </span>
            {user?.phone && (
              <span className="inline-flex items-center gap-1.5 font-mono">
                <Phone className="w-3.5 h-3.5 text-slate-400" />
                {user.phone}
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Read-Only Granted Permissions */}
      <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-2xs space-y-4">
        <div className="flex items-center gap-2">
          <ShieldCheck className="w-5 h-5 text-[#115E59]" />
          <div>
            <h2 className="text-sm font-bold text-slate-950">
              {t('Assigned Staff Portal Access', 'আপনার নির্ধারিত স্টাফ পোর্টাল এক্সেস')}
            </h2>
            <p className="text-[11px] text-slate-500">
              {t(
                'Managed by the Shop Master Administrator. Financial reports, shop settings, and user management remain Admin-only.',
                'শপ মাস্টার অ্যাডমিন দ্বারা নিয়ন্ত্রিত। ফিন্যান্সিয়াল রিপোর্ট, শপ সেটিংস এবং ইউজার ম্যানেজমেন্ট শুধুমাত্র অ্যাডমিনের জন্য সংরক্ষিত।'
              )}
            </p>
          </div>
        </div>

        <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
          {permissionChecklist.map((item) => (
            <div
              key={item.label}
              className="px-4 py-3 flex items-center justify-between gap-3 bg-white text-xs"
            >
              <span className="font-semibold text-slate-800">{item.label}</span>
              <div className="flex items-center gap-2 shrink-0">
                {item.granted ? (
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-800 border border-emerald-200">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    {item.editGranted ? t('View & Update', 'দেখা ও আপডেট') : t('View Only', 'শুধু দেখা')}
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-slate-100 text-slate-500 border border-slate-200">
                    <XCircle className="w-3.5 h-3.5" />
                    {t('Not Assigned', 'অনুমতি নেই')}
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
