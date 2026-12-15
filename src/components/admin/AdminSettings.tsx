import React, { useEffect, useMemo, useState } from 'react';
import { adminApi } from '../../services/api';
import { useTailor } from '../../context/TailorContext';
import { useAuth } from '../../context/AuthContext';
import { useRouter } from '../../context/RouterContext';
import { hasPermission } from '../../utils/permissions';
import { HomepageVisualBuilder } from './HomepageVisualBuilder';
import { DatabaseSchemaViewer } from './DatabaseSchemaViewer';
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
  ChevronDown,
  ChevronUp,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  MapPin,
  ArrowRight,
  AlertCircle,
  Eye,
  Undo2
} from 'lucide-react';

const DEFAULT_SMS_TEMPLATES = {
  smsTemplateConfirmation:
    'প্রিয় {customerName}, আপনার ডিজিটাল দর্জি সেলাই অর্ডার {orderNumber} সফলভাবে গৃহীত হয়েছে। মোট বিল ৳{amount}। ধন্যবাদ!',
  smsTemplateFabricPicked:
    'প্রিয় {customerName}, আপনার সেলাইয়ের কাপড় ডেলিভারি ম্যান সংগ্রহ করেছে (অর্ডার {orderNumber})। ওয়ার্কশপে কাটিং শুরু হচ্ছে।',
  smsTemplateInStitching:
    'প্রিয় {customerName}, আপনার অর্ডার {orderNumber}-এর সেলাই মাস্টার কারিগরের টেবিলে চলমান রয়েছে।',
  smsTemplateOutForDelivery:
    'প্রিয় {customerName}, আপনার তৈরি পোশাক (অর্ডার {orderNumber}) মান যাচাইয়ের পর ডেলিভারির জন্য রওয়ানা হয়েছে।',
} as const;

type SmsTemplateKey = keyof typeof DEFAULT_SMS_TEMPLATES;

const SMS_VARIABLES = [
  { token: '{customerName}', labelEn: 'Customer', labelBn: 'গ্রাহকের নাম' },
  { token: '{orderNumber}', labelEn: 'Order No.', labelBn: 'অর্ডার নং' },
  { token: '{amount}', labelEn: 'Amount', labelBn: 'মোট বিল' },
  { token: '{stage}', labelEn: 'Stage', labelBn: 'ধাপ' },
];

const renderSampleSmsPreview = (templateText: string, stageBn: string): string => {
  return (templateText || '')
    .replace(/\{customerName\}/g, 'রহিম উদ্দিন')
    .replace(/\{orderNumber\}/g, 'DD-2026-1042')
    .replace(/\{amount\}/g, '১,৮৫০')
    .replace(/\{stage\}/g, stageBn);
};

export const AdminSettings: React.FC = () => {
  const { t, updateShopSettingsState } = useTailor();
  const { user } = useAuth();
  const { currentPath, search, navigate } = useRouter();

  const canEdit = hasPermission(user, 'settings', 'edit');
  const isMasterAdmin = user?.role === 'admin';

  const isDatabaseRoute = (path: string, searchQuery: string): boolean => {
    const base = path.split('?')[0];
    if (base === '/admin/database') return true;
    const rawQuery = searchQuery || (path.includes('?') ? '?' + path.split('?')[1] : '');
    return new URLSearchParams(rawQuery).get('tab') === 'database';
  };

  const resolveTab = (path: string, searchQuery: string): 'homepage_studio' | 'operations' => {
    if (isDatabaseRoute(path, searchQuery)) return 'operations';
    const rawQuery = searchQuery || (path.includes('?') ? '?' + path.split('?')[1] : '');
    const tabParam = new URLSearchParams(rawQuery).get('tab');
    if (tabParam === 'operations') return 'operations';
    return 'homepage_studio';
  };

  const [settings, setSettings] = useState<any>(null);
  const [savedSnapshot, setSavedSnapshot] = useState<string>('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [savedSuccess, setSavedSuccess] = useState(false);
  const [activeSettingsTab, setActiveSettingsTab] = useState<'homepage_studio' | 'operations'>(() =>
    resolveTab(currentPath, search)
  );
  const [advancedOpen, setAdvancedOpen] = useState<boolean>(
    () => isMasterAdmin && isDatabaseRoute(currentPath, search)
  );

  useEffect(() => {
    setActiveSettingsTab(resolveTab(currentPath, search));
    if (isMasterAdmin && isDatabaseRoute(currentPath, search)) {
      setAdvancedOpen(true);
    }
  }, [currentPath, search, isMasterAdmin]);

  const fetchSettings = async () => {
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
  }, []);

  const hasUnsavedChanges = useMemo(() => {
    if (!settings || !savedSnapshot) return false;
    try {
      return JSON.stringify(settings) !== savedSnapshot;
    } catch {
      return false;
    }
  }, [settings, savedSnapshot]);

  const handleSwitchTab = (tab: 'homepage_studio' | 'operations') => {
    setActiveSettingsTab(tab);
    const targetUrl =
      tab === 'operations' ? '/admin/settings?tab=operations' : '/admin/settings?tab=homepage_studio';
    navigate(targetUrl);
  };

  const handleDiscardChanges = () => {
    if (!savedSnapshot) return;
    try {
      const parsed = JSON.parse(savedSnapshot);
      setSettings(parsed);
      toast.info(t('Unsaved changes discarded', 'অসংরক্ষিত পরিবর্তন বাতিল করা হয়েছে'));
    } catch {
      fetchSettings();
    }
  };

  const persistSettings = async (nextSettings: any) => {
    if (!canEdit) {
      toast.error(
        t('You have read-only access to shop settings.', 'আপনার কেবল দোকানের সেটিংস দেখার অনুমতি রয়েছে।')
      );
      return;
    }

    const emailVal = String(nextSettings?.email || '').trim();
    if (emailVal && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailVal)) {
      toast.error(t('Please enter a valid support email address.', 'অনুগ্রহ করে সঠিক সাপোর্ট ইমেইল দিন।'));
      return;
    }

    setSaving(true);
    setSavedSuccess(false);
    try {
      const res = await adminApi.updateSettings(nextSettings);
      const saved = res?.settings || nextSettings;
      setSettings(saved);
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
    await persistSettings(settings);
  };

  const appendSmsVariable = (field: SmsTemplateKey, token: string) => {
    if (!canEdit) return;
    setSettings((prev: any) => {
      const current = prev?.[field] ?? DEFAULT_SMS_TEMPLATES[field];
      const separator = current && !current.endsWith(' ') ? ' ' : '';
      return {
        ...prev,
        [field]: `${current}${separator}${token}`,
      };
    });
  };

  const resetSmsTemplate = (field: SmsTemplateKey) => {
    if (!canEdit) return;
    setSettings((prev: any) => ({
      ...prev,
      [field]: DEFAULT_SMS_TEMPLATES[field],
    }));
    toast.success(t('Template restored to default', 'টেমপ্লেট ডিফল্টে ফিরিয়ে আনা হয়েছে'));
  };

  const smsConfigs: {
    key: SmsTemplateKey;
    titleEn: string;
    titleBn: string;
    stageBn: string;
  }[] = [
    {
      key: 'smsTemplateConfirmation',
      titleEn: 'Order Confirmation SMS',
      titleBn: 'অর্ডার নিশ্চিতকরণ এসএমএস',
      stageBn: 'অর্ডার গৃহীত',
    },
    {
      key: 'smsTemplateFabricPicked',
      titleEn: 'Fabric Picked Up SMS',
      titleBn: 'কাপড় সংগ্রহ সম্পন্ন এসএমএস',
      stageBn: 'কাপড় সংগ্রহ সম্পন্ন',
    },
    {
      key: 'smsTemplateInStitching',
      titleEn: 'Stitching Progress SMS',
      titleBn: 'সেলাই চলমান এসএমএস',
      stageBn: 'সেলাই চলমান',
    },
    {
      key: 'smsTemplateOutForDelivery',
      titleEn: 'Out for Delivery SMS',
      titleBn: 'ডেলিভারি পথে এসএমএস',
      stageBn: 'ডেলিভারি পথে',
    },
  ];

  if (loading || !settings) {
    return (
      <div className="p-8 flex flex-col items-center justify-center text-[#475569] min-h-[340px]">
        <RefreshCw className="w-7 h-7 animate-spin text-[#1E293B] mb-3" />
        <span className="text-sm font-medium">{t('Loading settings...', 'সেটিংস লোড হচ্ছে...')}</span>
      </div>
    );
  }

  return (
    <div className="space-y-5 sm:space-y-6 w-full min-w-0 pb-20 sm:pb-8">
      {/* Header Row */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold font-serif-title text-[#0F172A] flex items-center gap-2">
            <Settings className="w-5 h-5 text-[#1E293B] shrink-0" />
            <span>{t('Shop Settings & Homepage', 'দোকানের সেটিংস ও হোমপেজ')}</span>
          </h1>
          <p className="text-xs text-[#475569] mt-1">
            {t(
              'Customize your storefront homepage layout, contact details, business hours, and live order SMS templates.',
              'হোমপেজ সাজানো, দোকানের যোগাযোগের তথ্য, খোলার সময় এবং স্বয়ংক্রিয় অর্ডার এসএমএস টেমপ্লেট পরিচালনা করুন।'
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {hasUnsavedChanges && canEdit && (
            <div className="flex items-center gap-1.5 px-3 py-1.5 bg-amber-50 border border-amber-200 text-amber-900 rounded-xl text-xs font-semibold">
              <AlertCircle className="w-3.5 h-3.5 text-amber-700 shrink-0" />
              <span>{t('Unsaved changes', 'অসংরক্ষিত পরিবর্তন রয়েছে')}</span>
            </div>
          )}

          {savedSuccess && (
            <div className="flex items-center gap-1.5 px-3.5 py-2 bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-xl text-xs font-semibold">
              <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
              <span>{t('Saved & live!', 'সংরক্ষিত ও লাইভ হয়েছে!')}</span>
            </div>
          )}
        </div>
      </div>

      {/* Read-only RBAC Notice */}
      {!canEdit && (
        <div className="flex items-start gap-2.5 px-4 py-3 rounded-2xl bg-[#EFECE6] border border-[#DCE0E6] text-[#334155] text-xs">
          <ShieldAlert className="w-4 h-4 text-[#1E293B] shrink-0 mt-0.5" />
          <span>
            {t(
              'You are viewing Shop Settings in read-only mode. Contact the shop owner to make changes.',
              'আপনি বর্তমানে দোকানের সেটিংস শুধুমাত্র দেখার মোডে (Read-Only) দেখছেন। কোনো পরিবর্তন করতে মালিকের অনুমতি প্রয়োজন।'
            )}
          </span>
        </div>
      )}

      {/* Clean 2-Tab Switcher (URL-Synced) */}
      <div className="flex items-center gap-1.5 bg-[#EFECE6] p-1 rounded-2xl border border-[#DCE0E6] w-full sm:w-fit">
        <button
          type="button"
          onClick={() => handleSwitchTab('homepage_studio')}
          className={`flex-1 sm:flex-initial min-h-[44px] px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer whitespace-nowrap ${
            activeSettingsTab === 'homepage_studio'
              ? 'bg-[#1E293B] text-[#FCFBF8]'
              : 'text-[#334155] hover:text-[#0F172A]'
          }`}
        >
          <Sparkles className="w-4 h-4 shrink-0" />
          <span>{t('Homepage Customizer', 'হোমপেজ কাস্টমাইজার')}</span>
        </button>

        <button
          type="button"
          onClick={() => handleSwitchTab('operations')}
          className={`flex-1 sm:flex-initial min-h-[44px] px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer whitespace-nowrap ${
            activeSettingsTab === 'operations'
              ? 'bg-[#1E293B] text-[#FCFBF8]'
              : 'text-[#334155] hover:text-[#0F172A]'
          }`}
        >
          <Sliders className="w-4 h-4 shrink-0" />
          <span>{t('Contacts & SMS', 'যোগাযোগ ও এসএমএস')}</span>
        </button>
      </div>

      {/* TAB 1: HOMEPAGE CUSTOMIZER */}
      {activeSettingsTab === 'homepage_studio' && (
        <HomepageVisualBuilder
          value={settings.homepageCustomization}
          saving={saving}
          readOnly={!canEdit}
          hasUnsavedChanges={hasUnsavedChanges}
          onChange={(nextHomepageConfig: HomepageCustomizationConfig) => {
            if (!canEdit) return;
            setSettings((prev: any) => ({
              ...prev,
              homepageCustomization: nextHomepageConfig,
            }));
          }}
          onSaveNow={async (configToSave: HomepageCustomizationConfig) => {
            const nextSettings = {
              ...settings,
              homepageCustomization: configToSave,
            };
            await persistSettings(nextSettings);
          }}
        />
      )}

      {/* TAB 2: CONTACTS, HOURS, SMS TEMPLATES & OWNER BACKUP */}
      {activeSettingsTab === 'operations' && (
        <div className="space-y-5">
          <form onSubmit={handleSave} className="space-y-5">
            {/* Shop Identity, Contact, WhatsApp & Business Hours */}
            <div className="bg-[#FCFBF8] rounded-2xl border border-[#DCE0E6] p-4 sm:p-5 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-bold text-[#0F172A] flex items-center gap-2">
                    <Phone className="w-4 h-4 text-[#1E293B]" />
                    <span>{t('Shop Contact, WhatsApp & Hours', 'দোকানের যোগাযোগ, হোয়াটসঅ্যাপ ও সময়')}</span>
                  </h2>
                  <p className="text-[11px] text-[#475569] mt-0.5">
                    {t(
                      'These details appear live on your storefront footer, order invoices, and customer support links.',
                      'এই তথ্যগুলো সরাসরি গ্রাহকদের ওয়েবসাইটের ফুটার, অর্ডার ইনভয়েস ও সাপোর্ট লিংকে দেখানো হয়।'
                    )}
                  </p>
                </div>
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
                    className="w-full min-h-[44px] px-3 py-2.5 bg-[#F6F4EF] border border-[#C5CBD4] rounded-xl text-[#0F172A] focus:outline-none focus:bg-[#FCFBF8] focus:border-[#1E293B] disabled:opacity-65"
                  />
                </div>

                <div>
                  <label className="block text-[#0F172A] font-semibold mb-1.5">
                    {t('Hotline Phone Number', 'হটলাইন ফোন নম্বর')}
                  </label>
                  <input
                    type="tel"
                    disabled={!canEdit}
                    value={settings.hotline || ''}
                    onChange={(e) => setSettings({ ...settings, hotline: e.target.value })}
                    placeholder="01700-824567"
                    className="w-full min-h-[44px] px-3 py-2.5 bg-[#F6F4EF] border border-[#C5CBD4] rounded-xl text-[#0F172A] font-mono tabular-nums focus:outline-none focus:bg-[#FCFBF8] focus:border-[#1E293B] disabled:opacity-65"
                  />
                </div>

                <div>
                  <label className="flex items-center gap-1.5 text-[#0F172A] font-semibold mb-1.5">
                    <MessageCircle className="w-3.5 h-3.5 text-[#1E293B]" />
                    <span>{t('WhatsApp Number', 'হোয়াটসঅ্যাপ নম্বর')}</span>
                  </label>
                  <input
                    type="tel"
                    disabled={!canEdit}
                    value={settings.whatsappNumber || ''}
                    onChange={(e) => setSettings({ ...settings, whatsappNumber: e.target.value })}
                    placeholder="+8801700824567"
                    className="w-full min-h-[44px] px-3 py-2.5 bg-[#F6F4EF] border border-[#C5CBD4] rounded-xl text-[#0F172A] font-mono tabular-nums focus:outline-none focus:bg-[#FCFBF8] focus:border-[#1E293B] disabled:opacity-65"
                  />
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
                    placeholder="atelier@digitaldorji.com"
                    className="w-full min-h-[44px] px-3 py-2.5 bg-[#F6F4EF] border border-[#C5CBD4] rounded-xl text-[#0F172A] font-mono focus:outline-none focus:bg-[#FCFBF8] focus:border-[#1E293B] disabled:opacity-65"
                  />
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
                    className="w-full min-h-[44px] px-3 py-2.5 bg-[#F6F4EF] border border-[#C5CBD4] rounded-xl text-[#0F172A] focus:outline-none focus:bg-[#FCFBF8] focus:border-[#1E293B] disabled:opacity-65"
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
                    className="w-full min-h-[44px] px-3 py-2.5 bg-[#F6F4EF] border border-[#C5CBD4] rounded-xl text-[#0F172A] focus:outline-none focus:bg-[#FCFBF8] focus:border-[#1E293B] disabled:opacity-65"
                  />
                </div>

                <div className="md:col-span-2">
                  <label className="block text-[#0F172A] font-semibold mb-1.5">
                    {t('Workshop / Showroom Address', 'প্রধান কারখানা বা শোরুমের ঠিকানা')}
                  </label>
                  <input
                    type="text"
                    disabled={!canEdit}
                    value={settings.address || ''}
                    onChange={(e) => setSettings({ ...settings, address: e.target.value })}
                    placeholder={t(
                      'e.g. Oxygen Mor, Bayazid Bostami Road, Chattogram',
                      'যেমন: অক্সিজেন মোড়, বায়েজিদ বোস্তামী রোড, চট্টগ্রাম'
                    )}
                    className="w-full min-h-[44px] px-3 py-2.5 bg-[#F6F4EF] border border-[#C5CBD4] rounded-xl text-[#0F172A] focus:outline-none focus:bg-[#FCFBF8] focus:border-[#1E293B] disabled:opacity-65"
                  />
                </div>
              </div>

              {/* Quick Shortcut to Delivery Zones & Fees */}
              <div className="pt-3 border-t border-[#E5E2DC] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-start gap-2.5 text-xs text-[#475569]">
                  <MapPin className="w-4 h-4 text-[#1E293B] shrink-0 mt-0.5" />
                  <span>
                    {t(
                      'Looking for delivery charges, free pickup zones, or workshop GPS coordinates?',
                      'ডেলিভারি চার্জ, ফ্রি পিকআপ এলাকা বা দোকানের ম্যাপ লোকেশন পরিবর্তন করতে চান?'
                    )}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => navigate('/admin/logistics?tab=zones')}
                  className="min-h-[44px] px-4 py-2 rounded-xl bg-[#EFECE6] hover:bg-[#E2DFD7] text-[#0F172A] border border-[#DCE0E6] text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                >
                  <span>{t('Open Zones & Fees', 'জোন ও চার্জ খুলুন')}</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {/* Automated SMS Notification Templates (Live Wired + Variable Chips + Sample Preview) */}
            <div className="bg-[#FCFBF8] rounded-2xl border border-[#DCE0E6] p-4 sm:p-5 space-y-4">
              <div>
                <h2 className="text-sm font-bold text-[#0F172A] flex items-center gap-2">
                  <MessageSquare className="w-4 h-4 text-[#1E293B]" />
                  <span>{t('Automated Customer SMS Templates', 'স্বয়ংক্রিয় গ্রাহক এসএমএস টেমপ্লেট')}</span>
                </h2>
                <p className="text-xs text-[#475569] mt-1">
                  {t(
                    'Active on real order placements and workflow status updates. Tap any variable below a template to insert it.',
                    'আসল অর্ডার কনফার্ম ও ধাপ পরিবর্তনের সময় এই বার্তাগুলো স্বয়ংক্রিয়ভাবে তৈরি হয়। যেকোনো ভেরিয়েবলে ট্যাপ করে দ্রুত যুক্ত করুন।'
                  )}
                </p>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 text-xs">
                {smsConfigs.map((cfg) => {
                  const currentVal = settings[cfg.key] ?? DEFAULT_SMS_TEMPLATES[cfg.key];
                  const isCustom = currentVal.trim() !== DEFAULT_SMS_TEMPLATES[cfg.key].trim();
                  const previewText = renderSampleSmsPreview(currentVal, cfg.stageBn);

                  return (
                    <div
                      key={cfg.key}
                      className="p-3.5 sm:p-4 bg-[#F6F4EF] rounded-xl border border-[#DCE0E6] space-y-2.5 flex flex-col"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <label className="text-[#0F172A] font-bold">
                          {t(cfg.titleEn, cfg.titleBn)}
                        </label>
                        <div className="flex items-center gap-2">
                          <span className="text-[11px] font-mono tabular-nums text-[#64748B]">
                            {currentVal.length} {t('chars', 'অক্ষর')}
                          </span>
                          {canEdit && isCustom && (
                            <button
                              type="button"
                              onClick={() => resetSmsTemplate(cfg.key)}
                              className="min-h-[32px] px-2.5 py-1 rounded-lg bg-[#FCFBF8] hover:bg-[#EFECE6] border border-[#C5CBD4] text-[#334155] text-[11px] font-semibold flex items-center gap-1 cursor-pointer whitespace-nowrap"
                              title={t('Restore default message', 'ডিফল্ট বার্তায় ফিরুন')}
                            >
                              <RotateCcw className="w-3 h-3" />
                              <span>{t('Default', 'ডিফল্ট')}</span>
                            </button>
                          )}
                        </div>
                      </div>

                      {/* 1-Tap Variable Insert Buttons */}
                      {canEdit && (
                        <div className="flex flex-wrap items-center gap-1.5">
                          {SMS_VARIABLES.map((v) => (
                            <button
                              key={v.token}
                              type="button"
                              onClick={() => appendSmsVariable(cfg.key, v.token)}
                              className="min-h-[34px] px-2.5 py-1 rounded-lg bg-[#FCFBF8] hover:bg-[#1E293B] hover:text-[#FCFBF8] border border-[#C5CBD4] text-[#334155] text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap"
                            >
                              + {t(v.labelEn, v.labelBn)}
                            </button>
                          ))}
                        </div>
                      )}

                      <textarea
                        disabled={!canEdit}
                        value={currentVal}
                        onChange={(e) => setSettings({ ...settings, [cfg.key]: e.target.value })}
                        rows={3}
                        maxLength={500}
                        className="w-full p-3 bg-[#FCFBF8] border border-[#C5CBD4] rounded-xl text-[#0F172A] text-xs leading-relaxed focus:outline-none focus:border-[#1E293B] disabled:opacity-65"
                      />

                      {/* Live Sample SMS Preview */}
                      <div className="pt-2 border-t border-[#DCE0E6]/80 space-y-1">
                        <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[#475569]">
                          <Eye className="w-3.5 h-3.5 text-[#1E293B]" />
                          <span>{t('Live SMS Preview:', 'লাইভ এসএমএস প্রিভিউ:')}</span>
                        </div>
                        <p className="text-xs text-[#1E293B] leading-relaxed bg-[#FCFBF8] px-3 py-2 rounded-lg border border-[#E5E2DC]">
                          {previewText}
                        </p>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Desktop Save Bar (and Sticky Mobile Save Bar when changes exist) */}
            {canEdit && (
              <div
                className={
                  hasUnsavedChanges
                    ? 'sticky bottom-16 lg:bottom-4 z-20 bg-[#FCFBF8]/95 backdrop-blur-sm border border-[#1E293B]/20 shadow-md rounded-2xl p-3 sm:p-3.5 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2.5'
                    : 'flex justify-end'
                }
              >
                {hasUnsavedChanges && (
                  <div className="flex items-center gap-2 text-xs font-semibold text-[#0F172A]">
                    <AlertCircle className="w-4 h-4 text-amber-700 shrink-0" />
                    <span>
                      {t('You have unsaved contact or SMS changes.', 'যোগাযোগ বা এসএমএস-এ অসংরক্ষিত পরিবর্তন রয়েছে।')}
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
                    disabled={saving}
                    className="flex-1 sm:flex-initial min-h-[44px] px-5 py-2.5 bg-[#1E293B] hover:bg-[#0F172A] text-[#FCFBF8] rounded-xl text-xs sm:text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 transition-colors whitespace-nowrap"
                  >
                    <Save className="w-4 h-4" />
                    <span>
                      {saving
                        ? t('Saving...', 'সংরক্ষণ হচ্ছে...')
                        : t('Save Contact & SMS Settings', 'যোগাযোগ ও এসএমএস সংরক্ষণ করুন')}
                    </span>
                  </button>
                </div>
              </div>
            )}
          </form>

          {/* Owner-Only Collapsible Advanced & Data Backup Section */}
          {isMasterAdmin && (
            <div className="bg-[#FCFBF8] rounded-2xl border border-[#DCE0E6] overflow-hidden">
              <button
                type="button"
                onClick={() => setAdvancedOpen((prev) => !prev)}
                className="w-full min-h-[56px] px-4 sm:px-5 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-[#F6F4EF] transition-colors cursor-pointer"
                aria-expanded={advancedOpen}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-9 h-9 rounded-xl bg-[#EFECE6] text-[#1E293B] flex items-center justify-center shrink-0">
                    <Database className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <span className="text-xs sm:text-sm font-bold text-[#0F172A] block truncate">
                      {t('Owner Data Backup & Database Viewer', 'মালিকের ডাটা ব্যাকআপ ও ডাটাবেস ভিউয়ার')}
                    </span>
                    <span className="text-[11px] text-[#475569] block truncate">
                      {t(
                        'Owner-only SQL/JSON backup downloads and live table records',
                        'শুধুমাত্র মালিকের জন্য SQL/JSON ব্যাকআপ ডাউনলোড ও লাইভ টেবিল রেকর্ড'
                      )}
                    </span>
                  </div>
                </div>
                {advancedOpen ? (
                  <ChevronUp className="w-4 h-4 text-[#475569] shrink-0" />
                ) : (
                  <ChevronDown className="w-4 h-4 text-[#475569] shrink-0" />
                )}
              </button>

              {advancedOpen && (
                <div className="p-4 sm:p-5 border-t border-[#DCE0E6] bg-[#F6F4EF]/60">
                  <DatabaseSchemaViewer />
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
