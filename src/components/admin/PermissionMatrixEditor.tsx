import React from 'react';
import { useTailor } from '../../context/TailorContext';
import {
  StaffRoleTier,
  PermissionModule,
  PermissionAction,
  GranularPermissions,
  StaffCapability,
  StaffCapabilities
} from '../../types/permissions';
import { DEFAULT_ROLE_PERMISSIONS } from '../../utils/permissions';
import {
  Shield,
  ShieldCheck,
  Eye,
  Edit3,
  Check,
  AlertTriangle,
  Scissors,
  Layers,
  ShoppingBag,
  Users,
  BarChart3,
  Settings,
  Lock
} from 'lucide-react';

interface PermissionMatrixEditorProps {
  roleTier: StaffRoleTier;
  onRoleTierChange: (newTier: StaffRoleTier) => void;
  modules: GranularPermissions;
  onModulesChange: (newModules: GranularPermissions) => void;
  capabilities?: StaffCapabilities;
  onCapabilitiesChange?: (newCaps: StaffCapabilities) => void;
  isSelf: boolean;
  canAssignAdmin: boolean;
  disabled?: boolean;
  hideRoleTierPicker?: boolean;
}

const CAPABILITY_DEFINITIONS: {
  key: StaffCapability;
  labelEn: string;
  labelBn: string;
  descEn: string;
  descBn: string;
  adminOnly?: boolean;
}[] = [
  {
    key: 'canViewAllLocalStops',
    labelEn: 'View All Local Stops (Dispatch Cover)',
    labelBn: 'সব লোকাল স্টপ দেখা (ডিসপ্যাচ কভার)',
    descEn: 'Allows viewing unassigned/other local stops (contact remains hidden until assigned).',
    descBn: 'নিজের বাইরের লোকাল স্টপ তালিকা দেখতে পারবে (অ্যাসাইন না হওয়া পর্যন্ত কন্টাক্ট লুকানো থাকবে)।',
  },
  {
    key: 'canViewCustomerContact',
    labelEn: 'View Customer Phone & Address',
    labelBn: 'গ্রাহকের ফোন ও ঠিকানা দেখা',
    descEn: 'Shows customer phone, email & street address in order details (off by default for Workshop & View-Only).',
    descBn: 'অর্ডারে গ্রাহকের ফোন, ইমেইল ও ঠিকানা দেখাবে (ওয়ার্কশপ ও ভিউ-অনলি রোলে ডিফল্ট বন্ধ)।',
  },
  {
    key: 'canAssignStaff',
    labelEn: 'Assign Tailors & Riders',
    labelBn: 'দর্জি ও রাইডার অ্যাসাইন করা',
    descEn: 'Permits assigning or reassigning orders to workshop artisans and delivery riders.',
    descBn: 'অর্ডারে ওয়ার্কশপ কারিগর ও ডেলিভারি রাইডার অ্যাসাইন বা পরিবর্তন করতে পারবে।',
  },
  {
    key: 'canManageAlterations',
    labelEn: 'Access Alterations Queue',
    labelBn: 'অল্টারেশন মডিউল এক্সেস',
    descEn: 'Grants access to the Alterations queue and creating/updating alteration requests.',
    descBn: 'অল্টারেশন কিউ দেখা ও নতুন অল্টারেশন রিকোয়েস্ট পরিচালনা করার অনুমতি।',
  },
  {
    key: 'canReversePayment',
    labelEn: 'Reverse Payments & Refunds',
    labelBn: 'পেমেন্ট রিভার্স ও রিফান্ড',
    descEn: 'High-privilege finance control: reverse COD/manual collections and issue refunds.',
    descBn: 'উচ্চতর ফিন্যান্স অনুমতি: পেমেন্ট রিভার্স ও রিফান্ড প্রদান (শুধুমাত্র অ্যাডমিন/ম্যানেজার)।',
    adminOnly: true,
  },
];

const MODULE_DEFINITIONS: {
  key: PermissionModule;
  labelEn: string;
  labelBn: string;
  icon: React.ComponentType<{ className?: string }>;
  descriptionEn: string;
  descriptionBn: string;
  actions: PermissionAction[];
}[] = [
  {
    key: 'orders',
    labelEn: 'Orders & Production',
    labelBn: 'অর্ডার ও প্রোডাকশন',
    icon: ShoppingBag,
    descriptionEn: 'Order follow-up, artisan stage updates, pickups & deliveries',
    descriptionBn: 'অর্ডার ফলো-আপ, কারিগর ধাপ আপডেট, পিকআপ ও ডেলিভারি',
    actions: ['view', 'create', 'edit', 'delete']
  },
  {
    key: 'catalog',
    labelEn: 'Bespoke Garments & Fabrics',
    labelBn: 'সেলাই পোশাক ও কাপড়',
    icon: Scissors,
    descriptionEn: 'Customization options, fabric pricing, garment styles & media',
    descriptionBn: 'কাস্টমাইজেশন অপশন, কাপড়ের দাম, পোশাকের স্টাইল ও ছবি',
    actions: ['view', 'create', 'edit', 'delete']
  },
  {
    key: 'readyMade',
    labelEn: 'Ready-Made & Stock',
    labelBn: 'রেডিমেড পোশাক ও স্টক',
    icon: Layers,
    descriptionEn: 'Ready-to-wear catalog, stock counts, sizes & coupons',
    descriptionBn: 'রেডিমেড ক্যাটালগ, স্টক সংখ্যা, সাইজ ও কুপন',
    actions: ['view', 'create', 'edit', 'delete']
  },
  {
    key: 'customers',
    labelEn: 'Customers & Sizing',
    labelBn: 'গ্রাহক ও মাপের ভল্ট',
    icon: Users,
    descriptionEn: 'Customer profiles, order history, saved measurements & addresses',
    descriptionBn: 'গ্রাহক প্রোফাইল, অর্ডার ইতিহাস, সংরক্ষিত মাপ ও ঠিকানা',
    actions: ['view', 'create', 'edit', 'delete']
  },
  {
    key: 'staff',
    labelEn: 'Team & Access Control',
    labelBn: 'টিম ও এক্সেস কন্ট্রোল',
    icon: ShieldCheck,
    descriptionEn: 'Workshop artisans, staff accounts & role permissions',
    descriptionBn: 'ওয়ার্কশপ কারিগর, স্টাফ অ্যাকাউন্ট ও পারমিশন পরিচালনা',
    actions: ['view', 'create', 'edit', 'delete', 'manage']
  },
  {
    key: 'reports',
    labelEn: 'Finance & Reports',
    labelBn: 'ফিন্যান্স ও রিপোর্ট',
    icon: BarChart3,
    descriptionEn: 'Revenue, expenses, payments & workshop performance reports',
    descriptionBn: 'আয়-ব্যয় হিসাব, পেমেন্ট ও দোকানের পারফরম্যান্স রিপোর্ট',
    actions: ['view', 'create', 'edit', 'delete']
  },
  {
    key: 'settings',
    labelEn: 'Shop Settings & SMS',
    labelBn: 'দোকানের সেটিংস ও এসএমএস',
    icon: Settings,
    descriptionEn: 'Homepage design, delivery zones, contacts & SMS templates',
    descriptionBn: 'হোমপেজ ডিজাইন, ডেলিভারি জোন, যোগাযোগ ও এসএমএস টেমপ্লেট',
    actions: ['view', 'create', 'edit', 'delete']
  }
];

const ACTION_LABELS: Record<PermissionAction, { en: string; bn: string }> = {
  view: { en: 'View', bn: 'দেখা' },
  create: { en: 'Create', bn: 'তৈরি' },
  edit: { en: 'Edit', bn: 'এডিট' },
  delete: { en: 'Delete', bn: 'ডিলিট' },
  manage: { en: 'Manage', bn: 'ম্যানেজ' },
};

export const PermissionMatrixEditor: React.FC<PermissionMatrixEditorProps> = ({
  roleTier,
  onRoleTierChange,
  modules,
  onModulesChange,
  capabilities,
  onCapabilitiesChange,
  isSelf,
  canAssignAdmin,
  disabled = false,
  hideRoleTierPicker = false
}) => {
  const { t } = useTailor();

  const handleSelectTier = (tier: StaffRoleTier) => {
    if (disabled || isSelf) return;
    if (tier === 'admin' && !canAssignAdmin) return;

    onRoleTierChange(tier);
    onModulesChange({ ...DEFAULT_ROLE_PERMISSIONS[tier] });
  };

  const handleToggleAction = (moduleKey: PermissionModule, action: PermissionAction) => {
    if (disabled || isSelf) return;
    if (moduleKey === 'staff' && action === 'manage' && !canAssignAdmin) return;

    const currentModule = modules[moduleKey];
    const currentVal = Boolean((currentModule as any)[action]);
    const updatedModule = {
      ...currentModule,
      [action]: !currentVal
    };

    onModulesChange({
      ...modules,
      [moduleKey]: updatedModule
    });
  };

  const tierCards: {
    key: StaffRoleTier;
    icon: React.ComponentType<{ className?: string }>;
    titleEn: string;
    titleBn: string;
    descEn: string;
    descBn: string;
    locked?: boolean;
  }[] = [
    {
      key: 'admin',
      icon: ShieldCheck,
      titleEn: 'Owner / Admin',
      titleBn: 'মালিক / অ্যাডমিন',
      descEn: 'Full access to products, orders, reports, settings, and team.',
      descBn: 'দোকান, অর্ডার, রিপোর্ট, সেটিংস ও টিমের সম্পূর্ণ এক্সেস।',
      locked: !canAssignAdmin,
    },
    {
      key: 'manager',
      icon: ShieldCheck,
      titleEn: 'Manager',
      titleBn: 'ম্যানেজার',
      descEn: 'Full Product Studio CRUD, orders & customer operations.',
      descBn: 'সকল প্রোডাক্ট, লাইব্রেরি, দাম ও অর্ডার পরিচালনা।',
    },
    {
      key: 'editor',
      icon: Edit3,
      titleEn: 'Editor (Staff)',
      titleBn: 'এডিটর (স্টাফ)',
      descEn: 'View, create, and edit orders & catalog; cannot delete or manage staff.',
      descBn: 'অর্ডার ও ক্যাটালগ তৈরি-এডিট সম্ভব; ডিলিট বা স্টাফ পরিচালনা নয়।',
    },
    {
      key: 'viewer',
      icon: Eye,
      titleEn: 'View-Only',
      titleBn: 'ভিউ-অনলি',
      descEn: 'Read and inspect reports, orders & products with no edit rights.',
      descBn: 'শুধুমাত্র দেখা ও যাচাই করা যাবে, কোনো পরিবর্তন নয়।',
    },
  ];

  return (
    <div className="space-y-4 text-xs">
      {/* Anti Self-Escalation Safeguard Notice */}
      {isSelf && (
        <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl flex items-start gap-2.5 text-amber-950">
          <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
          <div>
            <span className="font-bold block">
              {t('Self-Modification Safeguard Active', 'নিজের পারমিশন পরিবর্তনের সুরক্ষা সক্রিয়')}
            </span>
            <p className="text-[11px] text-amber-900 leading-relaxed mt-0.5">
              {t(
                'You cannot change your own role tier or permission levels. Ask another Shop Administrator if changes are required.',
                'আপনি নিজের রোল বা পারমিশন পরিবর্তন করতে পারবেন না। পরিবর্তনের জন্য অন্য অ্যাডমিনের সহায়তা নিন।'
              )}
            </p>
          </div>
        </div>
      )}

      {/* Role Tier Selection Cards (hidden when parent modal already provides Role Presets) */}
      {!hideRoleTierPicker && (
        <div>
          <div className="flex flex-wrap items-center justify-between gap-1 mb-2">
            <span className="text-[#0F172A] font-bold">
              {t('Role Tier & Base Preset', 'রোল টিয়ার ও মূল টেমপ্লেট')}
            </span>
            <span className="text-[11px] text-[#64748B]">
              {t('Sets default permissions below', 'নিচের ডিফল্ট পারমিশন সেট হবে')}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {tierCards.map((card) => {
              const Icon = card.icon;
              const isSelected = roleTier === card.key;
              const isDisabled = disabled || isSelf || Boolean(card.locked);

              return (
                <button
                  key={card.key}
                  type="button"
                  disabled={isDisabled}
                  onClick={() => handleSelectTier(card.key)}
                  className={`min-h-[60px] p-3 rounded-xl border text-left transition-colors ${
                    isSelected
                      ? 'bg-[#1E293B] border-[#1E293B] text-[#FCFBF8]'
                      : 'bg-[#F6F4EF] border-[#DCE0E6] hover:bg-[#EFECE6] text-[#0F172A]'
                  } ${isDisabled ? 'opacity-55 cursor-not-allowed' : 'cursor-pointer'}`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <Icon className={`w-4 h-4 shrink-0 ${isSelected ? 'text-[#FCFBF8]' : 'text-[#1E293B]'}`} />
                      <span className="font-bold text-xs">{t(card.titleEn, card.titleBn)}</span>
                    </div>
                    {isSelected && <Check className="w-4 h-4 text-[#FCFBF8] shrink-0" />}
                  </div>
                  <p
                    className={`text-[11px] mt-1 leading-snug ${
                      isSelected ? 'text-[#E2E8F0]' : 'text-[#475569]'
                    }`}
                  >
                    {t(card.descEn, card.descBn)}
                  </p>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Granular Permission Controls: Mobile Cards (< md) + Desktop Matrix (>= md) */}
      <div className="bg-[#FCFBF8] rounded-xl border border-[#DCE0E6] overflow-hidden">
        <div className="px-3.5 py-2.5 bg-[#EFECE6] border-b border-[#DCE0E6] flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Shield className="w-4 h-4 text-[#1E293B]" />
            <span className="font-bold text-[#0F172A] text-xs">
              {t('Module Permissions', 'মডিউল ভিত্তিক পারমিশন')}
            </span>
          </div>
          <span className="text-[11px] text-[#475569] font-mono uppercase">
            {roleTier}
          </span>
        </div>

        {/* MOBILE VIEW: Touch-friendly per-module cards (44px toggle buttons) */}
        <div className="md:hidden divide-y divide-[#E5E2DC]">
          {MODULE_DEFINITIONS.map((mod) => {
            const IconComponent = mod.icon;
            const modPerms: any = modules[mod.key] || {};

            return (
              <div key={mod.key} className="p-3.5 space-y-2.5">
                <div className="flex items-start gap-2.5">
                  <div className="w-8 h-8 rounded-lg bg-[#EFECE6] text-[#1E293B] flex items-center justify-center shrink-0">
                    <IconComponent className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <span className="font-bold text-[#0F172A] text-xs block">
                      {t(mod.labelEn, mod.labelBn)}
                    </span>
                    <span className="text-[11px] text-[#475569] block leading-snug">
                      {t(mod.descriptionEn, mod.descriptionBn)}
                    </span>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  {mod.actions.map((action) => {
                    const active = Boolean(modPerms[action]);
                    const actionDisabled =
                      disabled ||
                      isSelf ||
                      (mod.key === 'staff' && action === 'manage' && !canAssignAdmin);
                    const isDelete = action === 'delete';

                    return (
                      <button
                        key={action}
                        type="button"
                        disabled={actionDisabled}
                        onClick={() => handleToggleAction(mod.key, action)}
                        className={`min-h-[44px] px-3 py-2 rounded-xl border text-xs font-semibold flex items-center justify-between gap-2 transition-colors ${
                          active
                            ? isDelete
                              ? 'bg-rose-700 border-rose-700 text-white'
                              : 'bg-[#1E293B] border-[#1E293B] text-[#FCFBF8]'
                            : 'bg-[#F6F4EF] border-[#C5CBD4] text-[#334155]'
                        } ${actionDisabled ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'}`}
                      >
                        <span>{t(ACTION_LABELS[action].en, ACTION_LABELS[action].bn)}</span>
                        <span
                          className={`w-5 h-5 rounded-md flex items-center justify-center ${
                            active ? 'bg-white/20' : 'bg-[#FCFBF8] border border-[#C5CBD4]'
                          }`}
                        >
                          {active && <Check className="w-3.5 h-3.5" />}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>

        {/* DESKTOP VIEW: Clean Cream-Slate Matrix Table */}
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-[#DCE0E6] bg-[#F6F4EF] text-[11px] font-bold text-[#334155]">
                <th className="py-2.5 px-3.5">{t('Module', 'মডিউল')}</th>
                <th className="py-2.5 px-2 text-center w-16">{t('View', 'দেখা')}</th>
                <th className="py-2.5 px-2 text-center w-16">{t('Create', 'তৈরি')}</th>
                <th className="py-2.5 px-2 text-center w-16">{t('Edit', 'এডিট')}</th>
                <th className="py-2.5 px-2 text-center w-16">{t('Delete', 'ডিলিট')}</th>
                <th className="py-2.5 px-2 text-center w-20">{t('Manage', 'ম্যানেজ')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E5E2DC]">
              {MODULE_DEFINITIONS.map((mod) => {
                const IconComponent = mod.icon;
                const modPerms: any = modules[mod.key] || {};
                const canManageAction = mod.actions.includes('manage');

                const renderDesktopToggle = (action: PermissionAction, isDelete = false) => {
                  const active = Boolean(modPerms[action]);
                  const actionDisabled =
                    disabled ||
                    isSelf ||
                    (mod.key === 'staff' && action === 'manage' && !canAssignAdmin);

                  return (
                    <button
                      type="button"
                      role="checkbox"
                      aria-checked={active}
                      aria-label={`${t(mod.labelEn, mod.labelBn)} - ${t(ACTION_LABELS[action].en, ACTION_LABELS[action].bn)}`}
                      disabled={actionDisabled}
                      onClick={() => handleToggleAction(mod.key, action)}
                      className={`w-8 h-8 mx-auto rounded-lg border flex items-center justify-center transition-colors ${
                        active
                          ? isDelete
                            ? 'bg-rose-700 border-rose-700 text-white'
                            : 'bg-[#1E293B] border-[#1E293B] text-[#FCFBF8]'
                          : 'bg-[#F6F4EF] border-[#C5CBD4] text-transparent hover:border-[#1E293B]'
                      } ${actionDisabled ? 'opacity-45 cursor-not-allowed' : 'cursor-pointer'}`}
                    >
                      <Check className="w-4 h-4" />
                    </button>
                  );
                };

                return (
                  <tr key={mod.key} className="hover:bg-[#F6F4EF]/70 transition-colors">
                    <td className="py-2.5 px-3.5">
                      <div className="flex items-center gap-2.5">
                        <div className="w-8 h-8 rounded-lg bg-[#EFECE6] text-[#1E293B] flex items-center justify-center shrink-0">
                          <IconComponent className="w-4 h-4" />
                        </div>
                        <div className="min-w-0">
                          <span className="font-bold text-[#0F172A] block text-xs">
                            {t(mod.labelEn, mod.labelBn)}
                          </span>
                          <span className="text-[11px] text-[#475569] block leading-tight">
                            {t(mod.descriptionEn, mod.descriptionBn)}
                          </span>
                        </div>
                      </div>
                    </td>
                    <td className="py-2 px-2 text-center">{renderDesktopToggle('view')}</td>
                    <td className="py-2 px-2 text-center">{renderDesktopToggle('create')}</td>
                    <td className="py-2 px-2 text-center">{renderDesktopToggle('edit')}</td>
                    <td className="py-2 px-2 text-center">{renderDesktopToggle('delete', true)}</td>
                    <td className="py-2 px-2 text-center">
                      {canManageAction ? (
                        renderDesktopToggle('manage')
                      ) : (
                        <span className="text-xs text-[#94A3B8] font-mono">—</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Fine-grained Operational Capabilities (optional extra grants above least-privilege defaults) */}
      {capabilities && onCapabilitiesChange && (
        <div className="bg-[#FCFBF8] rounded-xl border border-[#DCE0E6] overflow-hidden">
          <div className="px-3.5 py-2.5 bg-[#EFECE6] border-b border-[#DCE0E6] flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Lock className="w-4 h-4 text-[#1E293B]" />
              <span className="font-bold text-[#0F172A] text-xs">
                {t('Operational Safety Controls', 'অপারেশনাল সুরক্ষা ও অতিরিক্ত অনুমতি')}
              </span>
            </div>
            <span className="text-[11px] text-[#475569]">
              {t('Least-privilege defaults', 'নিরাপদ ডিফল্ট')}
            </span>
          </div>
          <div className="divide-y divide-[#E5E2DC]">
            {CAPABILITY_DEFINITIONS.map((cap) => {
              const active = Boolean(capabilities[cap.key]);
              const capDisabled =
                disabled ||
                isSelf ||
                (Boolean(cap.adminOnly) && !canAssignAdmin);

              return (
                <div
                  key={cap.key}
                  className="p-3.5 flex items-center justify-between gap-3 hover:bg-[#F6F4EF]/60 transition-colors"
                >
                  <div className="min-w-0">
                    <span className="font-bold text-[#0F172A] text-xs block">
                      {t(cap.labelEn, cap.labelBn)}
                    </span>
                    <span className="text-[11px] text-[#475569] block leading-snug mt-0.5">
                      {t(cap.descEn, cap.descBn)}
                    </span>
                  </div>
                  <button
                    type="button"
                    role="checkbox"
                    aria-checked={active}
                    aria-label={t(cap.labelEn, cap.labelBn)}
                    disabled={capDisabled}
                    onClick={() => {
                      if (capDisabled) return;
                      onCapabilitiesChange({
                        ...capabilities,
                        [cap.key]: !active
                      });
                    }}
                    className={`w-10 h-6 rounded-full p-0.5 transition-colors shrink-0 flex items-center ${
                      active
                        ? cap.adminOnly
                          ? 'bg-rose-700 justify-end'
                          : 'bg-[#1E293B] justify-end'
                        : 'bg-[#CBD5E1] justify-start'
                    } ${capDisabled ? 'opacity-45 cursor-not-allowed' : 'cursor-pointer'}`}
                  >
                    <span className="w-5 h-5 rounded-full bg-white shadow-sm block" />
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
