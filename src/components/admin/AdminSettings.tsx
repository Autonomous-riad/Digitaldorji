import React, { useEffect, useState } from 'react';
import { adminApi } from '../../services/api';
import { useTailor } from '../../context/TailorContext';
import { useRouter } from '../../context/RouterContext';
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
  Sparkles,
  Sliders,
  Database,
  ChevronDown,
  ChevronUp,
  RefreshCw
} from 'lucide-react';

export const AdminSettings: React.FC = () => {
  const { t, updateShopSettingsState } = useTailor();
  const { currentPath, search } = useRouter();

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
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [savedSuccess, setSavedSuccess] = useState(false);
  const [activeSettingsTab, setActiveSettingsTab] = useState<'homepage_studio' | 'operations'>(() =>
    resolveTab(currentPath, search)
  );
  const [advancedOpen, setAdvancedOpen] = useState<boolean>(() => isDatabaseRoute(currentPath, search));

  useEffect(() => {
    setActiveSettingsTab(resolveTab(currentPath, search));
    if (isDatabaseRoute(currentPath, search)) {
      setAdvancedOpen(true);
    }
  }, [currentPath, search]);

  const fetchSettings = async () => {
    setLoading(true);
    try {
      const res = await adminApi.getSettings();
      const loaded = res.settings || {};
      setSettings(loaded);
      updateShopSettingsState(loaded);
    } catch (err) {
      console.error('Failed to load settings:', err);
      toast.error(t('Could not load shop settings.', 'সেটিংস লোড করা যায়নি।'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchSettings();
  }, []);

  const persistSettings = async (nextSettings: any) => {
    setSaving(true);
    setSavedSuccess(false);
    try {
      const res = await adminApi.updateSettings(nextSettings);
      const saved = res?.settings || nextSettings;
      setSettings(saved);
      updateShopSettingsState(saved);
      setSavedSuccess(true);
      toast.success(t('Settings saved successfully', 'সেটিংস সফলভাবে সংরক্ষিত হয়েছে'));
      setTimeout(() => setSavedSuccess(false), 4000);
    } catch (err) {
      console.error('Failed to save settings:', err);
      toast.error(t('Failed to save settings.', 'সেটিংস সংরক্ষণ করা যায়নি।'));
    } finally {
      setSaving(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    await persistSettings(settings);
  };

  if (loading || !settings) {
    return (
      <div className="p-8 flex flex-col items-center justify-center text-[#475569] min-h-[340px]">
        <RefreshCw className="w-7 h-7 animate-spin text-[#1E293B] mb-3" />
        <span className="text-sm font-medium">{t('Loading settings...', 'সেটিংস লোড হচ্ছে...')}</span>
      </div>
    );
  }

  return (
    <div className="space-y-5 sm:space-y-6 w-full min-w-0">
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold font-serif-title text-[#0F172A] flex items-center gap-2">
            <Settings className="w-5 h-5 text-[#1E293B]" />
            <span>{t('Shop Settings & Homepage', 'দোকানের সেটিংস ও হোমপেজ')}</span>
          </h1>
          <p className="text-xs text-[#475569] mt-1">
            {t(
              'Customize your storefront homepage layout, contact details, and customer SMS templates.',
              'হোমপেজ সাজানো, দোকানের যোগাযোগের তথ্য এবং গ্রাহক এসএমএস টেমপ্লেট পরিচালনা করুন।'
            )}
          </p>
        </div>

        {savedSuccess && (
          <div className="flex items-center gap-1.5 px-3.5 py-2 bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-xl text-xs font-semibold shrink-0">
            <CheckCircle2 className="w-4 h-4 text-emerald-700" />
            <span>{t('Saved & live!', 'সংরক্ষিত ও লাইভ হয়েছে!')}</span>
          </div>
        )}
      </div>

      {/* Clean 2-Tab Switcher */}
      <div className="flex items-center gap-1.5 bg-[#EFECE6] p-1 rounded-2xl border border-[#DCE0E6] w-full sm:w-fit">
        <button
          type="button"
          onClick={() => setActiveSettingsTab('homepage_studio')}
          className={`flex-1 sm:flex-initial min-h-[42px] px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer whitespace-nowrap ${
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
          onClick={() => setActiveSettingsTab('operations')}
          className={`flex-1 sm:flex-initial min-h-[42px] px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer whitespace-nowrap ${
            activeSettingsTab === 'operations'
              ? 'bg-[#1E293B] text-[#FCFBF8]'
              : 'text-[#334155] hover:text-[#0F172A]'
          }`}
        >
          <Sliders className="w-4 h-4 shrink-0" />
          <span>{t('Contacts & SMS', 'যোগাযোগ ও এসএমএস')}</span>
        </button>
      </div>

      {activeSettingsTab === 'homepage_studio' && (
        <HomepageVisualBuilder
          value={settings.homepageCustomization}
          saving={saving}
          onChange={(nextHomepageConfig: HomepageCustomizationConfig) => {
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

      {activeSettingsTab === 'operations' && (
        <div className="space-y-6">
          <form onSubmit={handleSave} className="space-y-5">
            {/* Contact & Shop Identity */}
            <div className="bg-[#FCFBF8] rounded-2xl border border-[#DCE0E6] p-4 sm:p-5 space-y-4">
              <h2 className="text-sm font-bold text-[#0F172A] flex items-center gap-2">
                <Phone className="w-4 h-4 text-[#1E293B]" />
                <span>{t('Shop Contact & Helpline', 'দোকানের যোগাযোগ ও হেল্পলাইন')}</span>
              </h2>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                <div>
                  <label className="block text-[#0F172A] font-semibold mb-1.5">
                    {t('Shop / Brand Name', 'দোকান বা ব্র্যান্ডের নাম')}
                  </label>
                  <input
                    type="text"
                    value={settings.shopName || ''}
                    onChange={(e) => setSettings({ ...settings, shopName: e.target.value })}
                    className="w-full min-h-[44px] px-3 py-2.5 bg-[#F6F4EF] border border-[#C5CBD4] rounded-xl text-[#0F172A] focus:outline-none focus:bg-[#FCFBF8] focus:border-[#1E293B]"
                  />
                </div>

                <div>
                  <label className="block text-[#0F172A] font-semibold mb-1.5">
                    {t('Hotline Phone Number', 'হটলাইন ফোন নম্বর')}
                  </label>
                  <input
                    type="text"
                    value={settings.hotline || ''}
                    onChange={(e) => setSettings({ ...settings, hotline: e.target.value })}
                    className="w-full min-h-[44px] px-3 py-2.5 bg-[#F6F4EF] border border-[#C5CBD4] rounded-xl text-[#0F172A] font-mono focus:outline-none focus:bg-[#FCFBF8] focus:border-[#1E293B]"
                  />
                </div>

                <div>
                  <label className="block text-[#0F172A] font-semibold mb-1.5">
                    {t('Support Email', 'সাপোর্ট ইমেইল')}
                  </label>
                  <input
                    type="email"
                    value={settings.email || ''}
                    onChange={(e) => setSettings({ ...settings, email: e.target.value })}
                    className="w-full min-h-[44px] px-3 py-2.5 bg-[#F6F4EF] border border-[#C5CBD4] rounded-xl text-[#0F172A] font-mono focus:outline-none focus:bg-[#FCFBF8] focus:border-[#1E293B]"
                  />
                </div>

                <div>
                  <label className="block text-[#0F172A] font-semibold mb-1.5">
                    {t('Workshop Address', 'প্রধান কারখানার ঠিকানা')}
                  </label>
                  <input
                    type="text"
                    value={settings.address || ''}
                    onChange={(e) => setSettings({ ...settings, address: e.target.value })}
                    className="w-full min-h-[44px] px-3 py-2.5 bg-[#F6F4EF] border border-[#C5CBD4] rounded-xl text-[#0F172A] focus:outline-none focus:bg-[#FCFBF8] focus:border-[#1E293B]"
                  />
                </div>
              </div>
            </div>

            {/* SMS Notification Templates */}
            <div className="bg-[#FCFBF8] rounded-2xl border border-[#DCE0E6] p-4 sm:p-5 space-y-4">
              <div>
                <h2 className="text-sm font-bold text-[#0F172A] flex items-center gap-2">
                  <MessageSquare className="w-4 h-4 text-[#1E293B]" />
                  <span>{t('Automated Customer SMS Templates', 'স্বয়ংক্রিয় গ্রাহক এসএমএস টেমপ্লেট')}</span>
                </h2>
                <p className="text-xs text-[#475569] mt-1">
                  {t('Available variables:', 'ব্যবহারযোগ্য ভেরিয়েবল:')}{' '}
                  <code className="text-[#0F172A] font-semibold font-mono">&#123;orderNumber&#125;</code>,{' '}
                  <code className="text-[#0F172A] font-semibold font-mono">&#123;customerName&#125;</code>,{' '}
                  <code className="text-[#0F172A] font-semibold font-mono">&#123;amount&#125;</code>,{' '}
                  <code className="text-[#0F172A] font-semibold font-mono">&#123;stage&#125;</code>
                </p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                <div>
                  <label className="block text-[#0F172A] font-semibold mb-1.5">
                    {t('Order Confirmation SMS', 'অর্ডার নিশ্চিতকরণ এসএমএস')}
                  </label>
                  <textarea
                    value={
                      settings.smsTemplateConfirmation ||
                      'প্রিয় {customerName}, আপনার ডিজিটাল দর্জি সেলাই অর্ডার {orderNumber} সফলভাবে গৃহীত হয়েছে। মোট বিল ৳{amount}। ধন্যবাদ!'
                    }
                    onChange={(e) => setSettings({ ...settings, smsTemplateConfirmation: e.target.value })}
                    rows={3}
                    className="w-full p-3 bg-[#F6F4EF] border border-[#C5CBD4] rounded-xl text-[#0F172A] text-xs focus:outline-none focus:bg-[#FCFBF8] focus:border-[#1E293B]"
                  />
                </div>

                <div>
                  <label className="block text-[#0F172A] font-semibold mb-1.5">
                    {t('Fabric Picked Up SMS', 'কাপড় সংগ্রহ সম্পন্ন এসএমএস')}
                  </label>
                  <textarea
                    value={
                      settings.smsTemplateFabricPicked ||
                      'প্রিয় {customerName}, আপনার সেলাইয়ের কাপড় ডেলিভারি ম্যান সংগ্রহ করেছে (অর্ডার {orderNumber})। ওয়ার্কশপে কাটিং শুরু হচ্ছে।'
                    }
                    onChange={(e) => setSettings({ ...settings, smsTemplateFabricPicked: e.target.value })}
                    rows={3}
                    className="w-full p-3 bg-[#F6F4EF] border border-[#C5CBD4] rounded-xl text-[#0F172A] text-xs focus:outline-none focus:bg-[#FCFBF8] focus:border-[#1E293B]"
                  />
                </div>

                <div>
                  <label className="block text-[#0F172A] font-semibold mb-1.5">
                    {t('Stitching Progress SMS', 'সেলাই চলমান এসএমএস')}
                  </label>
                  <textarea
                    value={
                      settings.smsTemplateInStitching ||
                      'প্রিয় {customerName}, আপনার অর্ডার {orderNumber}-এর সেলাই মাস্টার কারিগরের টেবিলে চলমান রয়েছে।'
                    }
                    onChange={(e) => setSettings({ ...settings, smsTemplateInStitching: e.target.value })}
                    rows={3}
                    className="w-full p-3 bg-[#F6F4EF] border border-[#C5CBD4] rounded-xl text-[#0F172A] text-xs focus:outline-none focus:bg-[#FCFBF8] focus:border-[#1E293B]"
                  />
                </div>

                <div>
                  <label className="block text-[#0F172A] font-semibold mb-1.5">
                    {t('Out for Delivery SMS', 'ডেলিভারি পথে এসএমএস')}
                  </label>
                  <textarea
                    value={
                      settings.smsTemplateOutForDelivery ||
                      'প্রিয় {customerName}, আপনার তৈরি পোশাক (অর্ডার {orderNumber}) মান যাচাইয়ের পর ডেলিভারির জন্য রওয়ানা হয়েছে।'
                    }
                    onChange={(e) => setSettings({ ...settings, smsTemplateOutForDelivery: e.target.value })}
                    rows={3}
                    className="w-full p-3 bg-[#F6F4EF] border border-[#C5CBD4] rounded-xl text-[#0F172A] text-xs focus:outline-none focus:bg-[#FCFBF8] focus:border-[#1E293B]"
                  />
                </div>
              </div>
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={saving}
                className="w-full sm:w-auto min-h-[46px] px-6 py-2.5 bg-[#1E293B] hover:bg-[#0F172A] text-[#FCFBF8] rounded-xl text-xs sm:text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 transition-colors"
              >
                <Save className="w-4 h-4" />
                <span>
                  {saving ? t('Saving...', 'সংরক্ষণ হচ্ছে...') : t('Save Contact & SMS Settings', 'যোগাযোগ ও এসএমএস সংরক্ষণ করুন')}
                </span>
              </button>
            </div>
          </form>

          {/* Collapsible Advanced & Data Backup Section (Database & SQL Export tucked away) */}
          <div className="bg-[#FCFBF8] rounded-2xl border border-[#DCE0E6] overflow-hidden">
            <button
              type="button"
              onClick={() => setAdvancedOpen((prev) => !prev)}
              className="w-full min-h-[52px] px-4 sm:px-5 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-[#F6F4EF] transition-colors cursor-pointer"
              aria-expanded={advancedOpen}
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <Database className="w-4 h-4 text-[#475569] shrink-0" />
                <div className="min-w-0">
                  <span className="text-xs sm:text-sm font-bold text-[#0F172A] block truncate">
                    {t('Advanced & Data Backup', 'অ্যাডভান্সড ও ডাটা ব্যাকআপ')}
                  </span>
                  <span className="text-[11px] text-[#475569] block truncate">
                    {t('Database schema overview and SQL export tools', 'ডাটাবেস কাঠামো ও এসকিউএল ব্যাকআপ টুল')}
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
              <div className="p-4 sm:p-5 border-t border-[#DCE0E6] bg-[#F6F4EF]/50">
                <DatabaseSchemaViewer />
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
