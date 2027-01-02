import React, { useEffect, useMemo, useRef, useState } from 'react';
import { adminApi } from '../../services/api';
import { useTailor } from '../../context/TailorContext';
import { useAuth } from '../../context/AuthContext';
import { useRouter } from '../../context/RouterContext';
import { canManageOrderFinance, hasPermission } from '../../utils/permissions';
import { HomepageVisualBuilder } from './HomepageVisualBuilder';
import { DatabaseSchemaViewer } from './DatabaseSchemaViewer';
import { AdminLocationsZonesSettings } from './AdminLocationsZonesSettings';
import { AdminStaff } from './AdminStaff';
import { AdminBrandPoliciesSettings } from './AdminBrandPoliciesSettings';
import { AdminAuditLogPanel } from './AdminAuditLogPanel';
import { AdminSSLCommerzStatusCard } from './AdminSSLCommerzStatusCard';
import { MfaSecurityCard } from '../common/MfaSecurityCard';
import { HomepageCustomizationConfig } from '../../data/defaultHomepageConfig';
import { toast } from 'sonner';
import {
  Settings,
  Save,
  CheckCircle2,
  Phone,
  MessageSquare,
  MessageCircle,
  Clock,
  Sparkles,
  Sliders,
  Database,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  MapPin,
  ArrowRight,
  AlertCircle,
  Eye,
  Undo2,
  Users,
  FileText,
  History,
  ChevronDown,
  ExternalLink
} from 'lucide-react';

import {
  DEFAULT_ORDER_MESSAGE_TEMPLATES,
  OrderMessageTemplateKey,
} from '../../utils/orderMessageTemplates';
import {
  buildTelHref,
  buildWhatsAppHref,
  CONTACT_INFO_CONFIG,
  resolveShopContact,
} from '../../config/contactInfo';

const DEFAULT_SMS_TEMPLATES = DEFAULT_ORDER_MESSAGE_TEMPLATES;

type SmsTemplateKey = OrderMessageTemplateKey;
type ShopSetupTab =
  | 'operations'
  | 'brand_policies'
  | 'homepage_studio'
  | 'zones'
  | 'team'
  | 'audit_log'
  | 'advanced';

const SHOP_AND_MESSAGES_FIELDS = [
  'shopName',
  'hotline',
  'whatsappNumber',
  'email',
  'address',
  'addressBn',
  'showroomAddress',
  'showroomAddressBn',
  'businessHoursEn',
  'businessHoursBn',
  'smsTemplateConfirmation',
  'smsTemplateFabricPicked',
  'smsTemplateInStitching',
  'smsTemplateReadyForDelivery',
  'smsTemplateOutForDelivery',
  'smsTemplateDelivered',
  'smsTemplateCancelled',
  'smsTemplateAlterationUpdate',
] as const;

const pickShopAndMessagesPayload = (raw: any): Record<string, any> => {
  const out: Record<string, any> = {};
  for (const field of SHOP_AND_MESSAGES_FIELDS) {
    if (raw?.[field] !== undefined) {
      out[field] = raw[field];
    }
  }
  return out;
};

const SMS_VARIABLES = [
  { token: '{customerName}', labelEn: 'Customer', labelBn: 'গ্রাহকের নাম' },
  { token: '{orderNumber}', labelEn: 'Order No.', labelBn: 'অর্ডার নং' },
  { token: '{amount}', labelEn: 'Amount', labelBn: 'মোট বিল' },
  { token: '{stage}', labelEn: 'Stage', labelBn: 'ধাপ' },
  { token: '{hotline}', labelEn: 'Hotline', labelBn: 'হটলাইন' },
];

const renderSampleSmsPreview = (templateText: string, stageBn: string, hotlinePreview?: string): string => {
  const resolvedHotline = hotlinePreview?.trim() || CONTACT_INFO_CONFIG.phone;
  return (templateText || '')
    .replace(/\{customerName\}/g, 'রহিম উদ্দিন')
    .replace(/\{orderNumber\}/g, 'DD-2026-1042')
    .replace(/\{amount\}/g, '১,৮৫০')
    .replace(/\{stage\}/g, stageBn)
    .replace(/\{hotline\}/g, resolvedHotline);
};

const normalizeBnPhoneDigits = (raw: string): string =>
  String(raw || '').replace(/[০-৯]/g, (ch) => String('০১২৩৪৫৬৭৮৯'.indexOf(ch)));

const validatePhoneInput = (raw: string): { valid: boolean; digits: string } => {
  const trimmed = normalizeBnPhoneDigits(raw).trim();
  if (!trimmed) return { valid: true, digits: '' };
  const digits = trimmed.replace(/\D/g, '');
  const allowedChars = /^[+\d\s\-()]+$/.test(trimmed);
  return {
    valid: allowedChars && digits.length >= 7 && digits.length <= 15,
    digits,
  };
};

const buildSafeTelHref = (raw: string): string => {
  const { valid } = validatePhoneInput(raw);
  if (!valid) return '';
  return buildTelHref(raw);
};

const buildSafeWhatsAppTestHref = (raw: string, shopName?: string): string => {
  const { valid } = validatePhoneInput(raw);
  if (!valid) return '';
  const label = (shopName || 'Digital Dorji').trim();
  return buildWhatsAppHref(
    raw,
    `আসসালামু আলাইকুম, ${label}-এর হোয়াটসঅ্যাপ নম্বর যাচাই বার্তা।`
  );
};

export const AdminSettings: React.FC = () => {
  const { t, lang, updateShopSettingsState } = useTailor();
  const { user } = useAuth();
  const { currentPath, search, navigate } = useRouter();

  const canViewSettings = hasPermission(user, 'settings', 'view');
  const canEdit = hasPermission(user, 'settings', 'edit');
  const canViewStaff = hasPermission(user, 'staff', 'view');
  const isMasterAdmin = user?.role === 'admin';

  const resolveTab = (path: string, searchQuery: string): ShopSetupTab => {
    const base = path.split('?')[0];
    const rawQuery = searchQuery || (path.includes('?') ? '?' + path.split('?')[1] : '');
    const tabParam = new URLSearchParams(rawQuery).get('tab');

    if (base === '/admin/staff' || base === '/admin/users' || tabParam === 'team') {
      return canViewStaff ? 'team' : 'operations';
    }
    if (base === '/admin/database' || tabParam === 'database' || tabParam === 'backup' || tabParam === 'advanced') {
      return isMasterAdmin ? 'advanced' : 'operations';
    }
    if (tabParam === 'zones') return canViewSettings ? 'zones' : 'operations';
    if (tabParam === 'brand_policies' || tabParam === 'policies' || tabParam === 'brand') {
      return canViewSettings ? 'brand_policies' : 'operations';
    }
    if (tabParam === 'audit_log' || tabParam === 'audit') {
      return canViewSettings ? 'audit_log' : 'operations';
    }
    if (tabParam === 'homepage_studio' || tabParam === 'homepage') {
      return canViewSettings ? 'homepage_studio' : 'operations';
    }
    if (tabParam === 'operations') return 'operations';
    if (!canViewSettings && canViewStaff) return 'team';
    return 'operations';
  };

  const [settings, setSettings] = useState<any>(null);
  const [savedSnapshot, setSavedSnapshot] = useState<string>('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [savedSuccess, setSavedSuccess] = useState(false);
  const [activeSetupTab, setActiveSetupTab] = useState<ShopSetupTab>(() =>
    resolveTab(currentPath, search)
  );
  const [openTemplateKey, setOpenTemplateKey] = useState<SmsTemplateKey | null>(
    'smsTemplateConfirmation'
  );
  const [showResetAllConfirm, setShowResetAllConfirm] = useState(false);
  const smsTextareaRefs = useRef<Partial<Record<SmsTemplateKey, HTMLTextAreaElement | null>>>({});

  useEffect(() => {
    setActiveSetupTab(resolveTab(currentPath, search));
  }, [currentPath, search, canViewSettings, canViewStaff, isMasterAdmin]);

  const fetchSettings = async () => {
    if (!canViewSettings) {
      setSettings({});
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const res = await adminApi.getSettings();
      const loaded = res.settings || {};
      setSettings(loaded);
      setSavedSnapshot(JSON.stringify(loaded));
      updateShopSettingsState(loaded);
    } catch (err) {
      console.error('Failed to load settings:', err);
      toast.error(t('Could not load shop settings.', 'দোকানের সেটিংস লোড করা যায়নি।'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchSettings();
  }, [canViewSettings]);

  const savedParsed = useMemo(() => {
    if (!savedSnapshot) return null;
    try {
      return JSON.parse(savedSnapshot);
    } catch {
      return null;
    }
  }, [savedSnapshot]);

  const hasUnsavedOperationsChanges = useMemo(() => {
    if (!settings || !savedParsed) return false;
    try {
      return (
        JSON.stringify(pickShopAndMessagesPayload(settings)) !==
        JSON.stringify(pickShopAndMessagesPayload(savedParsed))
      );
    } catch {
      return false;
    }
  }, [settings, savedParsed]);

  const hasUnsavedHomepageChanges = useMemo(() => {
    if (!settings || !savedParsed) return false;
    try {
      return (
        JSON.stringify(settings.homepageCustomization ?? null) !==
        JSON.stringify(savedParsed.homepageCustomization ?? null)
      );
    } catch {
      return false;
    }
  }, [settings, savedParsed]);

  const [hasUnsavedBrandPoliciesChanges, setHasUnsavedBrandPoliciesChanges] = useState(false);
  const [hasUnsavedZonesChanges, setHasUnsavedZonesChanges] = useState(false);

  const hasUnsavedChanges =
    activeSetupTab === 'homepage_studio'
      ? hasUnsavedHomepageChanges
      : activeSetupTab === 'operations'
      ? hasUnsavedOperationsChanges
      : activeSetupTab === 'brand_policies'
      ? hasUnsavedBrandPoliciesChanges
      : activeSetupTab === 'zones'
      ? hasUnsavedZonesChanges
      : false;

  useEffect(() => {
    if (
      !hasUnsavedOperationsChanges &&
      !hasUnsavedHomepageChanges &&
      !hasUnsavedBrandPoliciesChanges &&
      !hasUnsavedZonesChanges
    ) {
      return;
    }
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [
    hasUnsavedOperationsChanges,
    hasUnsavedHomepageChanges,
    hasUnsavedBrandPoliciesChanges,
    hasUnsavedZonesChanges,
  ]);

  const isBackupOverdue = useMemo(() => {
    if (!isMasterAdmin || !settings) return false;
    const raw = settings.lastBackupAt;
    if (!raw) return true;
    const parsed = new Date(raw).getTime();
    if (!Number.isFinite(parsed)) return true;
    return Date.now() - parsed >= 7 * 24 * 60 * 60 * 1000;
  }, [isMasterAdmin, settings]);

  const handleSwitchTab = (tab: ShopSetupTab) => {
    setActiveSetupTab(tab);
    const isStaffPortal = currentPath.startsWith('/staff');
    const baseRoute = isStaffPortal ? '/staff/settings' : '/admin/settings';
    navigate(`${baseRoute}?tab=${tab}`);
  };

  const handleDiscardChanges = () => {
    if (!savedParsed) return;
    setSettings((prev: any) => ({
      ...(prev || {}),
      ...pickShopAndMessagesPayload(savedParsed),
    }));
    toast.info(t('Unsaved changes discarded', 'অসংরক্ষিত পরিবর্তন বাতিল করা হয়েছে'));
  };

  const persistScopedSettings = async (scopedPatch: Record<string, any>) => {
    if (!canEdit) {
      toast.error(
        t('You have read-only access to shop settings.', 'আপনার কেবল দোকানের সেটিংস দেখার অনুমতি রয়েছে।')
      );
      return;
    }

    if (scopedPatch.email !== undefined) {
      const emailVal = String(scopedPatch.email || '').trim();
      if (emailVal && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailVal)) {
        toast.error(t('Please enter a valid support email address.', 'অনুগ্রহ করে সঠিক সাপোর্ট ইমেইল দিন।'));
        return;
      }
    }

    if (scopedPatch.hotline !== undefined) {
      const hotlineCheck = validatePhoneInput(String(scopedPatch.hotline || ''));
      if (!hotlineCheck.valid) {
        toast.error(
          t(
            'Please enter a valid hotline number (7–15 digits, no letters).',
            'অনুগ্রহ করে সঠিক হটলাইন নম্বর দিন (৭ থেকে ১৫টি সংখ্যা, কোনো অক্ষর নয়)।'
          )
        );
        return;
      }
    }

    if (scopedPatch.whatsappNumber !== undefined) {
      const waCheck = validatePhoneInput(String(scopedPatch.whatsappNumber || ''));
      if (!waCheck.valid) {
        toast.error(
          t(
            'Please enter a valid WhatsApp number (7–15 digits, no letters).',
            'অনুগ্রহ করে সঠিক হোয়াটসঅ্যাপ নম্বর দিন (৭ থেকে ১৫টি সংখ্যা, কোনো অক্ষর নয়)।'
          )
        );
        return;
      }
    }

    const normalizedPatch: Record<string, any> = { ...scopedPatch };
    if (normalizedPatch.hotline !== undefined) {
      normalizedPatch.hotline = normalizeBnPhoneDigits(String(normalizedPatch.hotline || '')).trim();
    }
    if (normalizedPatch.whatsappNumber !== undefined) {
      normalizedPatch.whatsappNumber = normalizeBnPhoneDigits(String(normalizedPatch.whatsappNumber || '')).trim();
    }

    setSaving(true);
    setSavedSuccess(false);
    try {
      const res = await adminApi.updateSettings(normalizedPatch);
      const saved = res?.settings || { ...(settings || {}), ...normalizedPatch };
      setSettings((prev: any) => {
        // Preserve any unsaved edits from the OTHER local tab (operations vs homepage) while syncing server state
        const merged = { ...saved };
        if (scopedPatch.homepageCustomization !== undefined && hasUnsavedOperationsChanges && prev) {
          Object.assign(merged, pickShopAndMessagesPayload(prev));
        }
        if (scopedPatch.homepageCustomization === undefined && hasUnsavedHomepageChanges && prev?.homepageCustomization !== undefined) {
          merged.homepageCustomization = prev.homepageCustomization;
        }
        return merged;
      });
      setSavedSnapshot(JSON.stringify(saved));
      updateShopSettingsState(saved);
      setSavedSuccess(true);
      toast.success(t('Settings saved and live!', 'সেটিংস সফলভাবে সংরক্ষিত ও লাইভ হয়েছে!'));
      setTimeout(() => setSavedSuccess(false), 4000);
    } catch (err: any) {
      console.error('Failed to save settings:', err);
      toast.error(err?.message || t('Failed to save settings.', 'সেটিংস সংরক্ষণ করা যায়নি।'));
    } finally {
      setSaving(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    await persistScopedSettings(pickShopAndMessagesPayload(settings));
  };

  const insertSmsVariableAtCursor = (field: SmsTemplateKey, token: string) => {
    if (!canEdit) return;
    const textarea = smsTextareaRefs.current[field];
    const current = String(settings?.[field] ?? DEFAULT_SMS_TEMPLATES[field]);

    const hasCursor =
      textarea &&
      typeof textarea.selectionStart === 'number' &&
      typeof textarea.selectionEnd === 'number';

    const start = hasCursor ? textarea.selectionStart : current.length;
    const end = hasCursor ? textarea.selectionEnd : current.length;
    const before = current.slice(0, start);
    const after = current.slice(end);
    const needsLeadingSpace = before.length > 0 && !/\s$/.test(before);
    const needsTrailingSpace = after.length > 0 && !/^\s/.test(after);
    const inserted = `${needsLeadingSpace ? ' ' : ''}${token}${needsTrailingSpace ? ' ' : ''}`;
    const nextValue = `${before}${inserted}${after}`.slice(0, 500);
    const nextCursorPos = Math.min(before.length + inserted.length, nextValue.length);

    setSettings((prev: any) => ({
      ...prev,
      [field]: nextValue,
    }));

    if (textarea) {
      requestAnimationFrame(() => {
        textarea.focus();
        textarea.setSelectionRange(nextCursorPos, nextCursorPos);
      });
    }
  };

  const resetSmsTemplate = (field: SmsTemplateKey) => {
    if (!canEdit) return;
    setSettings((prev: any) => ({
      ...prev,
      [field]: DEFAULT_SMS_TEMPLATES[field],
    }));
    toast.success(t('Template restored to default', 'টেমপ্লেট ডিফল্টে ফিরিয়ে আনা হয়েছে'));
  };

  const resetAllSmsTemplates = () => {
    if (!canEdit) return;
    setSettings((prev: any) => ({
      ...prev,
      ...DEFAULT_SMS_TEMPLATES,
    }));
    setShowResetAllConfirm(false);
    toast.success(
      t(
        'All 8 message templates restored to default (click Save to apply)',
        'সব ৮টি বার্তা ডিফল্টে ফেরানো হয়েছে (কার্যকর করতে সংরক্ষণ করুন)'
      )
    );
  };

  const smsConfigs: {
    key: SmsTemplateKey;
    titleEn: string;
    titleBn: string;
    stageBn: string;
  }[] = [
    {
      key: 'smsTemplateConfirmation',
      titleEn: 'Order Confirmed Update',
      titleBn: 'অর্ডার নিশ্চিতকরণ বার্তা',
      stageBn: 'অর্ডার গৃহীত',
    },
    {
      key: 'smsTemplateFabricPicked',
      titleEn: 'Fabric Collected / Received Update',
      titleBn: 'কাপড় সংগ্রহ / প্রাপ্তি বার্তা',
      stageBn: 'কাপড় সংগ্রহ সম্পন্ন',
    },
    {
      key: 'smsTemplateInStitching',
      titleEn: 'Cutting & Stitching Update',
      titleBn: 'কাটিং ও সেলাই চলমান বার্তা',
      stageBn: 'সেলাই চলমান',
    },
    {
      key: 'smsTemplateReadyForDelivery',
      titleEn: 'Ready for Delivery / Pickup Update',
      titleBn: 'ডেলিভারির জন্য প্রস্তুত বার্তা',
      stageBn: 'ডেলিভারির জন্য প্রস্তুত',
    },
    {
      key: 'smsTemplateOutForDelivery',
      titleEn: 'Out for Delivery / Shipped Update',
      titleBn: 'ডেলিভারি পথে / কুরিয়ার বার্তা',
      stageBn: 'ডেলিভারি পথে',
    },
    {
      key: 'smsTemplateDelivered',
      titleEn: 'Order Delivered / Thank You Message',
      titleBn: 'ডেলিভারি সম্পন্ন / ধন্যবাদ বার্তা',
      stageBn: 'ডেলিভারি সম্পন্ন',
    },
    {
      key: 'smsTemplateCancelled',
      titleEn: 'Order Cancelled Notice',
      titleBn: 'অর্ডার বাতিল বার্তা',
      stageBn: 'বাতিলকৃত',
    },
    {
      key: 'smsTemplateAlterationUpdate',
      titleEn: 'Free Alteration Status Update',
      titleBn: 'ফ্রি অলটারেশন আপডেট বার্তা',
      stageBn: 'অলটারেশন চলমান',
    },
  ];

  const setupTabs: {
    id: ShopSetupTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    visible: boolean;
  }[] = [
    {
      id: 'operations',
      label: t('Shop & Messages', 'দোকান ও বার্তা'),
      icon: Sliders,
      visible: canViewSettings,
    },
    {
      id: 'brand_policies',
      label: t('Brand & Policies', 'ব্র্যান্ড ও নীতিমালা'),
      icon: FileText,
      visible: canViewSettings,
    },
    {
      id: 'homepage_studio',
      label: t('Homepage', 'হোমপেজ'),
      icon: Sparkles,
      visible: canViewSettings,
    },
    {
      id: 'zones',
      label: t('Zones & Fees', 'জোন ও চার্জ'),
      icon: MapPin,
      visible: canViewSettings,
    },
    {
      id: 'team',
      label: t('Team & Artisans', 'টিম ও কারিগর'),
      icon: Users,
      visible: canViewStaff,
    },
    {
      id: 'audit_log',
      label: t('Activity Log', 'অ্যাক্টিভিটি লগ'),
      icon: History,
      visible: canViewSettings,
    },
    {
      id: 'advanced',
      label: t('Backup', 'ব্যাকআপ'),
      icon: Database,
      visible: isMasterAdmin,
    },
  ];

  const needsSettingsLoaded =
    activeSetupTab === 'operations' ||
    activeSetupTab === 'brand_policies' ||
    activeSetupTab === 'homepage_studio';

  return (
    <div className="space-y-5 sm:space-y-6 w-full min-w-0 pb-20 sm:pb-8">
      {/* Header Row */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl lg:text-[26px] font-bold font-serif-title text-[#0F172A] flex items-center gap-2 tracking-tight">
            <Settings className="w-5 h-5 lg:w-6 lg:h-6 text-[#1E293B] shrink-0" />
            <span>{t('Shop Setup', 'দোকান সেটআপ')}</span>
          </h1>
          <p className="text-xs lg:text-[13.5px] text-[#475569] mt-1">
            {t(
              'Configure your shop contact details, homepage, delivery zones, staff accounts, and backup tools in one place.',
              'দোকানের যোগাযোগের তথ্য, হোমপেজ, ডেলিভারি জোন, স্টাফ অ্যাকাউন্ট ও ব্যাকআপ টুল এক জায়গা থেকে পরিচালনা করুন।'
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {hasUnsavedChanges && canEdit && (needsSettingsLoaded || activeSetupTab === 'zones') && (
            <div className="flex items-center gap-1.5 px-3 py-1.5 bg-amber-50 border border-amber-200 text-amber-900 rounded-xl text-xs font-semibold">
              <AlertCircle className="w-3.5 h-3.5 text-amber-700 shrink-0" />
              <span>{t('Unsaved changes', 'অসংরক্ষিত পরিবর্তন রয়েছে')}</span>
            </div>
          )}

          {savedSuccess && needsSettingsLoaded && (
            <div className="flex items-center gap-1.5 px-3.5 py-2 bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-xl text-xs font-semibold">
              <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
              <span>{t('Saved & live!', 'সংরক্ষিত ও লাইভ হয়েছে!')}</span>
            </div>
          )}
        </div>
      </div>

      {/* Unified 5-Tab Setup Navigation */}
      <div className="flex items-center gap-1.5 bg-[#EFECE6] p-1 rounded-2xl lg:rounded-xl border border-[#DCE0E6] overflow-x-auto no-scrollbar">
        {setupTabs
          .filter((tab) => tab.visible)
          .map((tab) => {
            const Icon = tab.icon;
            const isActive = activeSetupTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => handleSwitchTab(tab.id)}
                className={`min-h-[44px] lg:min-h-[38px] px-3.5 sm:px-4 py-2 lg:py-1.5 rounded-xl lg:rounded-lg text-xs sm:text-sm lg:text-[13.5px] font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  isActive
                    ? 'bg-[#1E293B] text-[#FCFBF8]'
                    : 'text-[#334155] hover:text-[#0F172A]'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{tab.label}</span>
                {tab.id === 'advanced' && isBackupOverdue && (
                  <span
                    className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[10px] font-bold leading-none ${
                      isActive
                        ? 'bg-amber-400/20 text-amber-200 border border-amber-300/40'
                        : 'bg-amber-100 text-amber-900 border border-amber-300'
                    }`}
                    title={t('Weekly backup recommended', 'সাপ্তাহিক ব্যাকআপ নেওয়া জরুরি')}
                  >
                    <AlertCircle className="w-3 h-3 shrink-0" />
                    <span>{t('Due', 'জরুরি')}</span>
                  </span>
                )}
              </button>
            );
          })}
      </div>

      {/* Read-only RBAC Notice for Settings tabs */}
      {!canEdit && needsSettingsLoaded && (
        <div className="flex items-start gap-2.5 px-4 py-3 rounded-2xl bg-[#EFECE6] border border-[#DCE0E6] text-[#334155] text-xs">
          <ShieldAlert className="w-4 h-4 text-[#1E293B] shrink-0 mt-0.5" />
          <span>
            {t(
              'You are viewing Shop Setup in read-only mode. Contact the shop owner to make changes.',
              'আপনি বর্তমানে দোকান সেটআপ শুধুমাত্র দেখার মোডে (Read-Only) দেখছেন। কোনো পরিবর্তন করতে মালিকের অনুমতি প্রয়োজন।'
            )}
          </span>
        </div>
      )}

      {/* Loading state when settings object is still fetching */}
      {needsSettingsLoaded && (loading || !settings) ? (
        <div className="p-8 flex flex-col items-center justify-center text-[#475569] min-h-[280px] bg-[#FCFBF8] rounded-2xl border border-[#DCE0E6]">
          <RefreshCw className="w-7 h-7 animate-spin text-[#1E293B] mb-3" />
          <span className="text-sm font-medium">{t('Loading shop settings...', 'সেটিংস লোড হচ্ছে...')}</span>
        </div>
      ) : (
        <>
          {/* TAB 1: SHOP & SMS */}
          {activeSetupTab === 'operations' && settings && (() => {
            const hotlineValidation = validatePhoneInput(settings.hotline || '');
            const whatsappValidation = validatePhoneInput(settings.whatsappNumber || '');
            const emailVal = String(settings.email || '').trim();
            const isEmailInvalid = Boolean(emailVal) && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailVal);
            const hasFormValidationError =
              !hotlineValidation.valid || !whatsappValidation.valid || isEmailInvalid;

            const hotlineTestHref = buildSafeTelHref(settings.hotline || '');
            const whatsappTestHref = buildSafeWhatsAppTestHref(
              settings.whatsappNumber || '',
              settings.shopName
            );

            const customizedTemplateCount = smsConfigs.filter((cfg) => {
              const currentVal = String(settings[cfg.key] ?? DEFAULT_SMS_TEMPLATES[cfg.key]);
              return currentVal.trim() !== DEFAULT_SMS_TEMPLATES[cfg.key].trim();
            }).length;

            return (
              <form onSubmit={handleSave} className="space-y-5">
                {/* Shop Identity, Contact, WhatsApp & Business Hours */}
                <div className="bg-[#FCFBF8] rounded-2xl border border-[#DCE0E6] p-4 sm:p-5 space-y-4">
                  <div className="space-y-1">
                    <h2 className="text-sm sm:text-base font-bold text-[#0F172A] flex items-center gap-2">
                      <Phone className="w-4 h-4 text-[#1E293B] shrink-0" />
                      <span>{t('Shop Contact, WhatsApp & Hours', 'দোকানের যোগাযোগ, হোয়াটসঅ্যাপ ও সময়')}</span>
                    </h2>
                    <p className="text-xs text-[#475569] leading-relaxed">
                      {t(
                        'Auto-syncs live to: Footer · Contact Page · Homepage Shop Card · Print Invoices',
                        'একবার সেভ করলেই অটো-সিঙ্ক হয়: ফুটার · যোগাযোগ পেজ · হোমপেজ শপ কার্ড · প্রিন্ট ইনভয়েস'
                      )}
                    </p>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                    <div>
                      <label className="block text-[#0F172A] font-semibold mb-1.5">
                        {t('Shop / Brand Name', 'দোকান বা ব্র্যান্ডের নাম')}
                      </label>
                      <input
                        type="text"
                        disabled={!canEdit}
                        value={settings.shopName || ''}
                        onChange={(e) => setSettings({ ...settings, shopName: e.target.value })}
                        placeholder={t('e.g. Digital Dorji Atelier', 'যেমন: ডিজিটাল দর্জি')}
                        className="w-full min-h-[44px] px-3 py-2.5 bg-[#F6F4EF] border border-[#C5CBD4] rounded-xl text-sm sm:text-xs text-[#0F172A] focus:outline-none focus:bg-[#FCFBF8] focus:border-[#1E293B] disabled:opacity-65"
                      />
                    </div>

                    <div>
                      <div className="flex items-center justify-between gap-2 mb-1.5">
                        <label className="text-[#0F172A] font-semibold">
                          {t('Hotline Phone Number', 'হটলাইন ফোন নম্বর')}
                        </label>
                        {hotlineTestHref && (
                          <a
                            href={hotlineTestHref}
                            className="inline-flex items-center gap-1 text-xs font-semibold text-[#1E293B] hover:underline whitespace-nowrap shrink-0"
                          >
                            <Phone className="w-3 h-3" />
                            <span>{t('Test Call', 'কল টেস্ট')}</span>
                          </a>
                        )}
                      </div>
                      <input
                        type="tel"
                        inputMode="tel"
                        disabled={!canEdit}
                        value={settings.hotline || ''}
                        onChange={(e) => setSettings({ ...settings, hotline: e.target.value })}
                        placeholder={CONTACT_INFO_CONFIG.phone}
                        aria-invalid={!hotlineValidation.valid}
                        className={`w-full min-h-[44px] px-3 py-2.5 bg-[#F6F4EF] border rounded-xl text-sm sm:text-xs text-[#0F172A] font-mono tabular-nums focus:outline-none focus:bg-[#FCFBF8] disabled:opacity-65 ${
                          hotlineValidation.valid
                            ? 'border-[#C5CBD4] focus:border-[#1E293B]'
                            : 'border-rose-500 focus:border-rose-600'
                        }`}
                      />
                      {!hotlineValidation.valid && (
                        <p className="text-xs text-rose-700 mt-1 flex items-center gap-1">
                          <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                          <span>
                            {t(
                              `Use 7–15 digits without letters (e.g. ${CONTACT_INFO_CONFIG.phone}).`,
                              `অক্ষর ছাড়া ৭–১৫টি সংখ্যার সঠিক নম্বর দিন (যেমন: ${CONTACT_INFO_CONFIG.phone})।`
                            )}
                          </span>
                        </p>
                      )}
                    </div>

                    <div>
                      <div className="flex items-center justify-between gap-2 mb-1.5">
                        <label className="flex items-center gap-1.5 text-[#0F172A] font-semibold">
                          <MessageCircle className="w-3.5 h-3.5 text-[#1E293B]" />
                          <span>{t('WhatsApp Number', 'হোয়াটসঅ্যাপ নম্বর')}</span>
                        </label>
                        {whatsappTestHref && (
                          <a
                            href={whatsappTestHref}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 hover:underline whitespace-nowrap shrink-0"
                          >
                            <span>{t('Test WhatsApp', 'হোয়াটসঅ্যাপ টেস্ট')}</span>
                            <ExternalLink className="w-3 h-3" />
                          </a>
                        )}
                      </div>
                      <input
                        type="tel"
                        inputMode="tel"
                        disabled={!canEdit}
                        value={settings.whatsappNumber || ''}
                        onChange={(e) => setSettings({ ...settings, whatsappNumber: e.target.value })}
                        placeholder={CONTACT_INFO_CONFIG.whatsapp}
                        aria-invalid={!whatsappValidation.valid}
                        className={`w-full min-h-[44px] px-3 py-2.5 bg-[#F6F4EF] border rounded-xl text-sm sm:text-xs text-[#0F172A] font-mono tabular-nums focus:outline-none focus:bg-[#FCFBF8] disabled:opacity-65 ${
                          whatsappValidation.valid
                            ? 'border-[#C5CBD4] focus:border-[#1E293B]'
                            : 'border-rose-500 focus:border-rose-600'
                        }`}
                      />
                      {!whatsappValidation.valid && (
                        <p className="text-xs text-rose-700 mt-1 flex items-center gap-1">
                          <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                          <span>
                            {t(
                              `Use 7–15 digits without letters (e.g. ${CONTACT_INFO_CONFIG.whatsapp}).`,
                              'অক্ষর ছাড়া ৭–১৫টি সংখ্যার সঠিক হোয়াটসঅ্যাপ নম্বর দিন।'
                            )}
                          </span>
                        </p>
                      )}
                    </div>

                    <div>
                      <label className="block text-[#0F172A] font-semibold mb-1.5">
                        {t('Support Email', 'সাপোর্ট ইমেইল')}
                      </label>
                      <input
                        type="email"
                        disabled={!canEdit}
                        value={settings.email || ''}
                        onChange={(e) => setSettings({ ...settings, email: e.target.value })}
                        placeholder={CONTACT_INFO_CONFIG.email}
                        aria-invalid={isEmailInvalid}
                        className={`w-full min-h-[44px] px-3 py-2.5 bg-[#F6F4EF] border rounded-xl text-sm sm:text-xs text-[#0F172A] font-mono focus:outline-none focus:bg-[#FCFBF8] disabled:opacity-65 ${
                          isEmailInvalid
                            ? 'border-rose-500 focus:border-rose-600'
                            : 'border-[#C5CBD4] focus:border-[#1E293B]'
                        }`}
                      />
                      {isEmailInvalid && (
                        <p className="text-xs text-rose-700 mt-1 flex items-center gap-1">
                          <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                          <span>{t('Enter a valid email address.', 'সঠিক ইমেইল ঠিকানা দিন।')}</span>
                        </p>
                      )}
                    </div>

                    <div>
                      <label className="flex items-center gap-1.5 text-[#0F172A] font-semibold mb-1.5">
                        <Clock className="w-3.5 h-3.5 text-[#1E293B]" />
                        <span>{t('Business Hours (Bangla)', 'দোকান খোলার সময় (বাংলা)')}</span>
                      </label>
                      <input
                        type="text"
                        disabled={!canEdit}
                        value={settings.businessHoursBn || ''}
                        onChange={(e) => setSettings({ ...settings, businessHoursBn: e.target.value })}
                        placeholder="শনি–বৃহঃ সকাল ১০টা – রাত ৯টা"
                        className="w-full min-h-[44px] px-3 py-2.5 bg-[#F6F4EF] border border-[#C5CBD4] rounded-xl text-sm sm:text-xs text-[#0F172A] focus:outline-none focus:bg-[#FCFBF8] focus:border-[#1E293B] disabled:opacity-65"
                      />
                    </div>

                    <div>
                      <label className="flex items-center gap-1.5 text-[#0F172A] font-semibold mb-1.5">
                        <Clock className="w-3.5 h-3.5 text-[#1E293B]" />
                        <span>{t('Business Hours (English)', 'দোকান খোলার সময় (ইংরেজি)')}</span>
                      </label>
                      <input
                        type="text"
                        disabled={!canEdit}
                        value={settings.businessHoursEn || ''}
                        onChange={(e) => setSettings({ ...settings, businessHoursEn: e.target.value })}
                        placeholder="Sat–Thu: 10:00 AM – 9:00 PM"
                        className="w-full min-h-[44px] px-3 py-2.5 bg-[#F6F4EF] border border-[#C5CBD4] rounded-xl text-sm sm:text-xs text-[#0F172A] focus:outline-none focus:bg-[#FCFBF8] focus:border-[#1E293B] disabled:opacity-65"
                      />
                    </div>

                    <div className="md:col-span-2">
                      <label className="block text-[#0F172A] font-semibold mb-1.5">
                        {t('Workshop Address (Matches Map Hub)', 'কারখানার ঠিকানা (ম্যাপ হাব অনুযায়ী)')}
                      </label>
                      <input
                        type="text"
                        disabled={!canEdit}
                        value={settings.address || ''}
                        onChange={(e) => setSettings({ ...settings, address: e.target.value })}
                        placeholder={CONTACT_INFO_CONFIG.workshopAddressEn}
                        className="w-full min-h-[44px] px-3 py-2.5 bg-[#F6F4EF] border border-[#C5CBD4] rounded-xl text-sm sm:text-xs text-[#0F172A] focus:outline-none focus:bg-[#FCFBF8] focus:border-[#1E293B] disabled:opacity-65"
                      />
                    </div>

                    <div className="md:col-span-2">
                      <label className="block text-[#0F172A] font-semibold mb-1">
                        {t(
                          'Shop / Showroom Address (Optional — leave blank if same as workshop)',
                          'শপ / শোরুমের ঠিকানা (ঐচ্ছিক — কারখানার সাথে একই হলে খালি রাখুন)'
                        )}
                      </label>
                      <input
                        type="text"
                        disabled={!canEdit}
                        value={settings.showroomAddress || ''}
                        onChange={(e) => setSettings({ ...settings, showroomAddress: e.target.value })}
                        placeholder={t(
                          'Leave blank if same as workshop; if different, both will be labeled separately everywhere.',
                          'একই ঠিকানা হলে খালি রাখুন; ভিন্ন হলে সাইট জুড়ে "কারখানা" ও "শপ" আলাদাভাবে দেখাবে।'
                        )}
                        className="w-full min-h-[44px] px-3 py-2.5 bg-[#F6F4EF] border border-[#C5CBD4] rounded-xl text-sm sm:text-xs text-[#0F172A] focus:outline-none focus:bg-[#FCFBF8] focus:border-[#1E293B] disabled:opacity-65"
                      />
                    </div>
                  </div>

                  {/* Quick Shortcut to Zones & Fees Tab */}
                  <div className="pt-3 border-t border-[#E5E2DC] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex items-start gap-2.5 text-xs text-[#475569]">
                      <MapPin className="w-4 h-4 text-[#1E293B] shrink-0 mt-0.5" />
                      <span>
                        {t(
                          'Need to adjust delivery charges, free pickup zones, or workshop GPS coordinates?',
                          'ডেলিভারি চার্জ, ফ্রি পিকআপ এলাকা বা দোকানের ম্যাপ লোকেশন পরিবর্তন করতে চান?'
                        )}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleSwitchTab('zones')}
                      className="min-h-[44px] px-4 py-2 rounded-xl bg-[#EFECE6] hover:bg-[#E2DFD7] text-[#0F172A] border border-[#DCE0E6] text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                    >
                      <span>{t('Open Zones & Fees', 'জোন ও চার্জ খুলুন')}</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {/* Customer Order Update Message Templates — Collapsible Mobile-First Accordion */}
                <div className="bg-[#FCFBF8] rounded-2xl border border-[#DCE0E6] p-4 sm:p-5 space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                    <div className="space-y-1 min-w-0">
                      <h2 className="text-sm sm:text-base font-bold text-[#0F172A] flex items-center gap-2">
                        <MessageSquare className="w-4 h-4 text-[#1E293B] shrink-0" />
                        <span>{t('Customer Order Update Templates (In-App & WhatsApp)', 'গ্রাহক অর্ডার আপডেট বার্তা (অ্যাপ ও হোয়াটসঅ্যাপ)')}</span>
                      </h2>
                      <p className="text-xs text-[#475569] leading-relaxed">
                        {t(
                          'All 8 templates automatically power both in-app notifications and 1-Click WhatsApp messages. Tap any stage below to edit.',
                          'সব ৮টি বার্তাই স্বয়ংক্রিয়ভাবে গ্রাহকের অ্যাপ নোটিফিকেশন ও ১-ক্লিক হোয়াটসঅ্যাপ মেসেজে ব্যবহৃত হয়। এডিট করতে যেকোনো ধাপে ট্যাপ করুন।'
                        )}
                      </p>
                      <p className="text-xs text-[#64748B] font-mono tabular-nums pt-0.5">
                        {t(
                          `${smsConfigs.length} templates · ${customizedTemplateCount} customized`,
                          `মোট ${smsConfigs.length}টি বার্তা · ${customizedTemplateCount}টি কাস্টমাইজ করা`
                        )}
                      </p>
                    </div>

                    {canEdit && customizedTemplateCount > 0 && !showResetAllConfirm && (
                      <button
                        type="button"
                        onClick={() => setShowResetAllConfirm(true)}
                        className="min-h-[44px] px-3.5 py-2 rounded-xl bg-[#F6F4EF] hover:bg-[#EFECE6] border border-[#C5CBD4] text-[#334155] text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 transition-colors"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>{t('Reset All to Default', 'সব ডিফল্টে ফিরুন')}</span>
                      </button>
                    )}
                  </div>

                  {canEdit && showResetAllConfirm && (
                    <div className="rounded-xl border border-amber-300 bg-amber-50/70 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="flex items-start gap-2 text-xs text-amber-950">
                        <AlertCircle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                        <span>
                          {t(
                            'Restore all 8 order message templates back to their original Bangla defaults?',
                            'সব ৮টি অর্ডার বার্তাকে মূল ডিফল্ট লেখায় ফিরিয়ে আনতে চান? (সেভ করার আগে চাইলে বাতিল করতে পারবেন)'
                          )}
                        </span>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => setShowResetAllConfirm(false)}
                          className="min-h-[44px] px-3.5 py-2 rounded-xl bg-[#FCFBF8] hover:bg-[#EFECE6] border border-[#C5CBD4] text-[#334155] text-xs font-semibold cursor-pointer whitespace-nowrap"
                        >
                          {t('Cancel', 'না, থাকুক')}
                        </button>
                        <button
                          type="button"
                          onClick={resetAllSmsTemplates}
                          className="min-h-[44px] px-3.5 py-2 rounded-xl bg-[#1E293B] hover:bg-[#0F172A] text-[#FCFBF8] text-xs font-semibold cursor-pointer whitespace-nowrap"
                        >
                          {t('Yes, Reset All', 'হ্যাঁ, সব ডিফল্ট করুন')}
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Collapsible Accordion List */}
                  <div className="rounded-xl border border-[#DCE0E6] divide-y divide-[#DCE0E6] overflow-hidden bg-[#FCFBF8]">
                    {smsConfigs.map((cfg, index) => {
                      const currentVal = String(settings[cfg.key] ?? DEFAULT_SMS_TEMPLATES[cfg.key]);
                      const isCustom = currentVal.trim() !== DEFAULT_SMS_TEMPLATES[cfg.key].trim();
                      const isOpen = openTemplateKey === cfg.key;
                      const previewText = renderSampleSmsPreview(
                        currentVal,
                        cfg.stageBn,
                        resolveShopContact(settings).phoneDisplay
                      );

                      return (
                        <div key={cfg.key} className={isOpen ? 'bg-[#F6F4EF]/70' : 'bg-[#FCFBF8]'}>
                          <button
                            type="button"
                            onClick={() => setOpenTemplateKey(isOpen ? null : cfg.key)}
                            aria-expanded={isOpen}
                            className="w-full min-h-[56px] px-3.5 sm:px-4 py-3 text-left flex items-center justify-between gap-3 hover:bg-[#F6F4EF] transition-colors cursor-pointer"
                          >
                            <div className="min-w-0 flex-1 space-y-0.5">
                              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                                <span className="text-xs sm:text-sm font-bold text-[#0F172A]">
                                  {index + 1}. {t(cfg.titleEn, cfg.titleBn)}
                                </span>
                                <span className="text-[#94A3B8]" aria-hidden="true">·</span>
                                <span
                                  className={`text-xs font-semibold ${
                                    isCustom ? 'text-emerald-700' : 'text-[#64748B]'
                                  }`}
                                >
                                  {isCustom ? t('Custom', 'কাস্টম') : t('Default', 'ডিফল্ট')}
                                </span>
                                <span className="text-[#94A3B8]" aria-hidden="true">·</span>
                                <span className="text-xs font-mono tabular-nums text-[#64748B]">
                                  {currentVal.length} {t('chars', 'অক্ষর')}
                                </span>
                              </div>
                              {!isOpen && (
                                <p className="text-xs text-[#475569] truncate">
                                  {previewText}
                                </p>
                              )}
                            </div>

                            <ChevronDown
                              className={`w-4 h-4 text-[#475569] shrink-0 transition-transform duration-200 ${
                                isOpen ? 'rotate-180' : ''
                              }`}
                            />
                          </button>

                          {isOpen && (
                            <div className="px-3.5 sm:px-4 pb-4 pt-2 space-y-3 border-t border-[#E5E2DC]">
                              {canEdit && (
                                <div className="space-y-1.5">
                                  <div className="flex flex-wrap items-center justify-between gap-2">
                                    <span className="text-xs font-medium text-[#475569]">
                                      {t(
                                        'Tap a tag to insert at cursor:',
                                        'কার্সারের জায়গায় ট্যাগ বসাতে ট্যাপ করুন:'
                                      )}
                                    </span>
                                    {isCustom && (
                                      <button
                                        type="button"
                                        onClick={() => resetSmsTemplate(cfg.key)}
                                        className="min-h-[44px] px-3 py-2 rounded-xl bg-[#FCFBF8] hover:bg-[#EFECE6] border border-[#C5CBD4] text-[#334155] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
                                        title={t('Restore default message', 'ডিফল্ট বার্তায় ফিরুন')}
                                      >
                                        <RotateCcw className="w-3.5 h-3.5" />
                                        <span>{t('Restore Default', 'ডিফল্ট করুন')}</span>
                                      </button>
                                    )}
                                  </div>

                                  <div className="flex flex-wrap items-center gap-2">
                                    {SMS_VARIABLES.map((v) => (
                                      <button
                                        key={v.token}
                                        type="button"
                                        onClick={() => insertSmsVariableAtCursor(cfg.key, v.token)}
                                        className="min-h-[44px] px-3 py-2 rounded-xl bg-[#FCFBF8] hover:bg-[#1E293B] hover:text-[#FCFBF8] border border-[#C5CBD4] text-[#1E293B] text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0"
                                      >
                                        + {t(v.labelEn, v.labelBn)}
                                      </button>
                                    ))}
                                  </div>
                                </div>
                              )}

                              <textarea
                                ref={(el) => {
                                  smsTextareaRefs.current[cfg.key] = el;
                                }}
                                disabled={!canEdit}
                                value={currentVal}
                                onChange={(e) => setSettings({ ...settings, [cfg.key]: e.target.value })}
                                rows={4}
                                maxLength={500}
                                className="w-full p-3 bg-[#FCFBF8] border border-[#C5CBD4] rounded-xl text-[#0F172A] text-sm sm:text-xs leading-relaxed focus:outline-none focus:border-[#1E293B] disabled:opacity-65"
                              />

                              <div className="space-y-1.5">
                                <div className="flex items-center justify-between gap-2 text-xs font-semibold text-[#475569]">
                                  <span className="inline-flex items-center gap-1.5">
                                    <Eye className="w-3.5 h-3.5 text-[#1E293B]" />
                                    <span>{t('Live Customer Preview:', 'গ্রাহক যে বার্তা দেখবেন:')}</span>
                                  </span>
                                  <span className="font-mono tabular-nums text-[#64748B]">
                                    {currentVal.length}/500
                                  </span>
                                </div>
                                <p className="text-xs sm:text-[13px] text-[#1E293B] leading-relaxed bg-[#FCFBF8] px-3 py-2.5 rounded-xl border border-[#DCE0E6]">
                                  {previewText}
                                </p>
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Save Bar */}
                {canEdit && (
                  <div
                    className={
                      hasUnsavedChanges
                        ? 'sticky bottom-20 lg:bottom-4 z-20 bg-[#FCFBF8]/95 backdrop-blur-sm border border-[#1E293B]/20 shadow-md rounded-2xl p-3 sm:p-3.5 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2.5'
                        : 'flex justify-end'
                    }
                  >
                    {hasUnsavedChanges && (
                      <div className="flex items-center gap-2 text-xs font-semibold text-[#0F172A]">
                        <AlertCircle className="w-4 h-4 text-amber-700 shrink-0" />
                        <span>
                          {t('You have unsaved contact or message changes.', 'যোগাযোগ বা বার্তায় অসংরক্ষিত পরিবর্তন রয়েছে।')}
                        </span>
                      </div>
                    )}

                    <div className="flex items-center gap-2 justify-end">
                      {hasUnsavedChanges && (
                        <button
                          type="button"
                          disabled={saving}
                          onClick={handleDiscardChanges}
                          className="min-h-[44px] px-4 py-2 rounded-xl bg-[#EFECE6] hover:bg-[#E2DFD7] text-[#334155] text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
                        >
                          <Undo2 className="w-3.5 h-3.5" />
                          <span>{t('Discard', 'বাতিল')}</span>
                        </button>
                      )}

                      <button
                        type="submit"
                        disabled={saving || hasFormValidationError}
                        className="flex-1 sm:flex-initial min-h-[44px] px-5 py-2.5 bg-[#1E293B] hover:bg-[#0F172A] text-[#FCFBF8] rounded-xl text-xs sm:text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 transition-colors whitespace-nowrap"
                      >
                        <Save className="w-4 h-4" />
                        <span>
                          {saving
                            ? t('Saving...', 'সংরক্ষণ হচ্ছে...')
                            : t('Save Shop & Message Settings', 'দোকান ও বার্তা সংরক্ষণ করুন')}
                        </span>
                      </button>
                    </div>
                  </div>
                )}
              </form>
            );
          })()}

          {activeSetupTab === 'operations' && settings && canManageOrderFinance(user) && (
            <AdminSSLCommerzStatusCard />
          )}

          {activeSetupTab === 'operations' && (user?.role === 'admin' || user?.role === 'staff') && (
            <MfaSecurityCard language={lang} />
          )}

          {/* TAB 1B: BRAND LOGO, SOCIAL LINKS & POLICY PAGES */}
          {activeSetupTab === 'brand_policies' && settings && (
            <AdminBrandPoliciesSettings
              settings={settings}
              readOnly={!canEdit}
              saving={saving}
              onSaveScoped={persistScopedSettings}
              onDirtyChange={setHasUnsavedBrandPoliciesChanges}
            />
          )}

          {/* TAB 2: HOMEPAGE CUSTOMIZER */}
          {activeSetupTab === 'homepage_studio' && settings && (
            <HomepageVisualBuilder
              value={settings.homepageCustomization}
              shopSettings={settings}
              saving={saving}
              readOnly={!canEdit}
              hasUnsavedChanges={hasUnsavedHomepageChanges}
              onNavigateTab={(targetTab) => handleSwitchTab(targetTab)}
              onDiscardChanges={() => {
                if (!savedParsed) return;
                setSettings((prev: any) => ({
                  ...(prev || {}),
                  homepageCustomization: savedParsed.homepageCustomization,
                }));
                toast.info(
                  t('Unsaved homepage changes discarded', 'হোমপেজের অসংরক্ষিত পরিবর্তন বাতিল করা হয়েছে')
                );
              }}
              onChange={(nextHomepageConfig: HomepageCustomizationConfig) => {
                if (!canEdit) return;
                setSettings((prev: any) => ({
                  ...prev,
                  homepageCustomization: nextHomepageConfig,
                }));
              }}
              onSaveNow={async (configToSave: HomepageCustomizationConfig) => {
                await persistScopedSettings({ homepageCustomization: configToSave });
              }}
            />
          )}

          {/* TAB 3: ZONES & FEES */}
          {activeSetupTab === 'zones' && canViewSettings && (
            <AdminLocationsZonesSettings
              onDirtyChange={setHasUnsavedZonesChanges}
              onSettingsSaved={(saved) => {
                setSettings((prev: any) => {
                  const next = { ...saved };
                  if (hasUnsavedOperationsChanges && prev) {
                    Object.assign(next, pickShopAndMessagesPayload(prev));
                  }
                  if (hasUnsavedHomepageChanges && prev?.homepageCustomization !== undefined) {
                    next.homepageCustomization = prev.homepageCustomization;
                  }
                  return next;
                });
                setSavedSnapshot(JSON.stringify(saved));
              }}
            />
          )}

          {/* TAB 4: TEAM & ARTISANS */}
          {activeSetupTab === 'team' && canViewStaff && (
            <AdminStaff embedded />
          )}

          {/* TAB 5: ADMIN ACTIVITY AUDIT LOG */}
          {activeSetupTab === 'audit_log' && canViewSettings && (
            <AdminAuditLogPanel />
          )}

          {/* TAB 6: SHOP DATA BACKUP (Owner Only) */}
          {activeSetupTab === 'advanced' && isMasterAdmin && (
            <DatabaseSchemaViewer onBackupMutated={fetchSettings} />
          )}
        </>
      )}
    </div>
  );
};
