import React, { useEffect, useState } from 'react';
import { adminApi } from '../../services/api';
import { useTailor } from '../../context/TailorContext';
import { useRouter } from '../../context/RouterContext';
import { HomepageVisualBuilder } from './HomepageVisualBuilder';
import { DatabaseSchemaViewer } from './DatabaseSchemaViewer';
import { HomepageCustomizationConfig } from '../../data/defaultHomepageConfig';
import { Settings, Save, CheckCircle2, Phone, MessageSquare, Sparkles, Sliders, Database, MapPin, ArrowUpRight } from 'lucide-react';

export const AdminSettings: React.FC = () => {
  const { t, updateShopSettingsState } = useTailor();
  const { currentPath, search, navigate } = useRouter();
  const resolveTab = (path: string, searchQuery: string): 'homepage_studio' | 'operations' | 'database' => {
    const base = path.split('?')[0];
    if (base === '/admin/database') return 'database';
    const rawQuery = searchQuery || (path.includes('?') ? '?' + path.split('?')[1] : '');
    const tabParam = new URLSearchParams(rawQuery).get('tab');
    if (tabParam === 'database') return 'database';
    if (tabParam === 'operations') return 'operations';
    return 'homepage_studio';
  };
  const [settings, setSettings] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [savedSuccess, setSavedSuccess] = useState(false);
  const [activeSettingsTab, setActiveSettingsTab] = useState<'homepage_studio' | 'operations' | 'database'>(() =>
    resolveTab(currentPath, search)
  );

  useEffect(() => {
    setActiveSettingsTab(resolveTab(currentPath, search));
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
      setTimeout(() => setSavedSuccess(false), 4000);
    } catch (err) {
      console.error('Failed to save settings:', err);
    } finally {
      setSaving(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    await persistSettings(settings);
  };

  if (loading || !settings) {
    return <div className="p-8 text-center text-xs font-semibold text-slate-600">Loading settings...</div>;
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold font-serif-title text-slate-950 flex items-center gap-2">
            <Settings className="w-5 h-5 text-indigo-700" />
            <span>{t('Master Atelier Settings & Homepage Visual Customizer', 'মাস্টার সেটিংস ও হোমপেজ কাস্টমাইজার')}</span>
          </h1>
          <p className="text-xs text-slate-600 mt-1">
            {t(
              'Freely customize all homepage tabs, buttons, text, bar positions, sizes, logos, backgrounds, images, and operational rules.',
              'হোমপেজের সকল বাটন, ট্যাব, বার পজিশন, সাইজ, লোগো, ব্যাকগ্রাউন্ড, রঙ এবং কারখানার অপারেশনাল নিয়মাবলী কাস্টমাইজ করুন।'
            )}
          </p>
        </div>

        {savedSuccess && (
          <div className="flex items-center gap-1.5 px-3 py-1.5 bg-emerald-50 border border-emerald-200 text-green-700 rounded-xl text-xs font-bold shadow-xs">
            <CheckCircle2 className="w-4 h-4 text-green-700" />
            <span>{t('Settings saved & published live!', 'সেটিংস সফলভাবে সংরক্ষিত ও লাইভ আপডেট হয়েছে!')}</span>
          </div>
        )}
      </div>

      {/* Master Settings Mode Switcher */}
      <div className="flex flex-wrap items-center gap-2 bg-slate-100 p-1.5 rounded-2xl border border-slate-200">
        <button
          type="button"
          onClick={() => setActiveSettingsTab('homepage_studio')}
          className={`flex-1 sm:flex-none px-4 py-2.5 rounded-xl text-xs sm:text-sm font-extrabold flex items-center justify-center gap-2 transition-all cursor-pointer ${
            activeSettingsTab === 'homepage_studio'
              ? 'bg-indigo-700 text-white shadow-xs'
              : 'bg-white text-slate-700 hover:bg-slate-200 border border-slate-200'
          }`}
        >
          <Sparkles className="w-4 h-4" />
          <span>{t('1. Homepage & Storefront Customizer (Drag & Drop)', '১. হোমপেজ ও স্টোরফ্রন্ট কাস্টমাইজার (ড্র্যাগ অ্যান্ড ড্রপ)')}</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveSettingsTab('operations')}
          className={`flex-1 sm:flex-none px-4 py-2.5 rounded-xl text-xs sm:text-sm font-extrabold flex items-center justify-center gap-2 transition-all cursor-pointer ${
            activeSettingsTab === 'operations'
              ? 'bg-indigo-700 text-white shadow-xs'
              : 'bg-white text-slate-700 hover:bg-slate-200 border border-slate-200'
          }`}
        >
          <Sliders className="w-4 h-4" />
          <span>{t('2. Atelier Contacts & SMS Templates', '২. যোগাযোগ ও এসএমএস টেমপ্লেট')}</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveSettingsTab('database')}
          className={`flex-1 sm:flex-none px-4 py-2.5 rounded-xl text-xs sm:text-sm font-extrabold flex items-center justify-center gap-2 transition-all cursor-pointer ${
            activeSettingsTab === 'database'
              ? 'bg-indigo-700 text-white shadow-xs'
              : 'bg-white text-slate-700 hover:bg-slate-200 border border-slate-200'
          }`}
        >
          <Database className="w-4 h-4" />
          <span>{t('3. Database & SQL Export', '৩. ডাটাবেস ও এসকিউএল এক্সপোর্ট')}</span>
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
      <form onSubmit={handleSave} className="space-y-6">
        {/* Relocation Shortcut Banner */}
        <div className="bg-indigo-50/70 rounded-2xl border border-indigo-200 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="p-2 rounded-xl bg-white border border-indigo-200 text-indigo-700 shrink-0">
              <MapPin className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-slate-950">
                {t('Locations, Pickup Zones, Radius & Delivery Fees Have Moved', 'লোকেশন, পিকআপ জোন, রেডিয়াস ও ডেলিভারি চার্জ এখন পিকআপ ও ডেলিভারিতে')}
              </h2>
              <p className="text-xs text-slate-700 mt-0.5">
                {t(
                  'Configure pickup zones, interactive radius coverage, turnaround days, and tiered delivery pricing inside Pickups & Delivery → Locations, Zones & Fees.',
                  'পিকআপ এলাকা, রেডিয়াস ম্যাপ, ডেলিভারি সময় এবং চার্জ এখন পিকআপ ও ডেলিভারি সেকশনের “লোকেশন, জোন ও চার্জ” ট্যাব থেকে নিয়ন্ত্রণ করুন।'
                )}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => navigate('/admin/logistics?tab=zones')}
            className="px-4 py-2 bg-purple-950 hover:bg-purple-900 text-cream-50 rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 self-start sm:self-center shadow-xs"
          >
            <span>{t('Open Locations, Zones & Fees', 'লোকেশন, জোন ও চার্জ খুলুন')}</span>
            <ArrowUpRight className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Contact & Atelier Identity */}
        <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4 shadow-xs">
          <h2 className="text-sm font-bold text-slate-950 flex items-center gap-2">
            <Phone className="w-4 h-4 text-indigo-700" />
            <span>{t('Atelier Contact & Support Channels', 'যোগাযোগ ও হেল্পলাইন')}</span>
          </h2>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
            <div>
              <label className="block text-slate-900 font-semibold mb-1">Brand Name / Atelier Name</label>
              <input
                type="text"
                value={settings.shopName || ''}
                onChange={(e) => setSettings({ ...settings, shopName: e.target.value })}
                className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-600"
              />
            </div>

            <div>
              <label className="block text-slate-900 font-semibold mb-1">Hotline Phone Number</label>
              <input
                type="text"
                value={settings.hotline || ''}
                onChange={(e) => setSettings({ ...settings, hotline: e.target.value })}
                className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl text-slate-900 font-mono focus:outline-none focus:ring-2 focus:ring-indigo-600"
              />
            </div>

            <div>
              <label className="block text-slate-900 font-semibold mb-1">Official Support Email</label>
              <input
                type="email"
                value={settings.email || ''}
                onChange={(e) => setSettings({ ...settings, email: e.target.value })}
                className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl text-slate-900 font-mono focus:outline-none focus:ring-2 focus:ring-indigo-600"
              />
            </div>

            <div>
              <label className="block text-slate-900 font-semibold mb-1">Central Atelier Workshop Address</label>
              <input
                type="text"
                value={settings.address || ''}
                onChange={(e) => setSettings({ ...settings, address: e.target.value })}
                className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-600"
              />
            </div>
          </div>
        </div>

        {/* SMS Notification Templates Customizer */}
        <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4 shadow-xs">
          <h2 className="text-sm font-bold text-slate-950 flex items-center gap-2">
            <MessageSquare className="w-4 h-4 text-indigo-700" />
            <span>Automated Customer SMS Notification Templates</span>
          </h2>
          <p className="text-xs text-slate-600">
            Customize SMS messages sent automatically when orders progress through pipeline stages. Variables available: <code className="text-indigo-700 font-bold font-mono">&#123;orderNumber&#125;</code>, <code className="text-indigo-700 font-bold font-mono">&#123;customerName&#125;</code>, <code className="text-indigo-700 font-bold font-mono">&#123;amount&#125;</code>, <code className="text-indigo-700 font-bold font-mono">&#123;stage&#125;</code>.
          </p>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
            <div>
              <label className="block text-slate-900 font-semibold mb-1">Order Confirmation SMS Template:</label>
              <textarea
                value={settings.smsTemplateConfirmation || 'প্রিয় {customerName}, আপনার ডিজিটাল দর্জি সেলাই অর্ডার {orderNumber} সফলভাবে গৃহীত হয়েছে। মোট বিল ৳{amount}। ধন্যবাদ!'}
                onChange={(e) => setSettings({ ...settings, smsTemplateConfirmation: e.target.value })}
                rows={3}
                className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl text-slate-900 font-mono text-xs focus:outline-none focus:ring-2 focus:ring-indigo-600"
              />
            </div>

            <div>
              <label className="block text-slate-900 font-semibold mb-1">Fabric Picked Up SMS Template:</label>
              <textarea
                value={settings.smsTemplateFabricPicked || 'প্রিয় {customerName}, আপনার সেলাইয়ের কাপড় ডেলিভারি ম্যান সংগ্রহ করেছে (অর্ডার {orderNumber})। ওয়ার্কশপে কাটিং প্রসেসিং শুরু হচ্ছে।'}
                onChange={(e) => setSettings({ ...settings, smsTemplateFabricPicked: e.target.value })}
                rows={3}
                className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl text-slate-900 font-mono text-xs focus:outline-none focus:ring-2 focus:ring-indigo-600"
              />
            </div>

            <div>
              <label className="block text-slate-900 font-semibold mb-1">Stitching Milestone Progress SMS Template:</label>
              <textarea
                value={settings.smsTemplateInStitching || 'প্রিয় {customerName}, আপনার অর্ডার {orderNumber} এর সেলাই মাস্টার কারিগরের টেবিলে চলমান রয়েছে।'}
                onChange={(e) => setSettings({ ...settings, smsTemplateInStitching: e.target.value })}
                rows={3}
                className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl text-slate-900 font-mono text-xs focus:outline-none focus:ring-2 focus:ring-indigo-600"
              />
            </div>

            <div>
              <label className="block text-slate-900 font-semibold mb-1">Out for Delivery SMS Template:</label>
              <textarea
                value={settings.smsTemplateOutForDelivery || 'প্রিয় {customerName}, আপনার তৈরি পোশাক (অর্ডার {orderNumber}) কোয়ালিটি চেকের পর ডেলিভারির জন্য রওয়ানা হয়েছে।'}
                onChange={(e) => setSettings({ ...settings, smsTemplateOutForDelivery: e.target.value })}
                rows={3}
                className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl text-slate-900 font-mono text-xs focus:outline-none focus:ring-2 focus:ring-indigo-600"
              />
            </div>
          </div>
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={saving}
            className="px-6 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-semibold flex items-center gap-2 cursor-pointer shadow-xs"
          >
            <Save className="w-4 h-4" />
            <span>{saving ? t('Saving...', 'সংরক্ষণ হচ্ছে...') : t('Save Contact & SMS Settings', 'যোগাযোগ ও এসএমএস সংরক্ষণ করুন')}</span>
          </button>
        </div>
      </form>
      )}

      {activeSettingsTab === 'database' && <DatabaseSchemaViewer />}
    </div>
  );
};
