import React, { useMemo, useRef, useState } from 'react';
import { uploadApi } from '../../services/api';
import { useTailor } from '../../context/TailorContext';
import { toast } from 'sonner';
import {
  Image as ImageIcon,
  Upload,
  Trash2,
  Share2,
  FileText,
  Save,
  RotateCcw,
  ExternalLink,
  Loader2,
  Globe
} from 'lucide-react';

type PolicyPageKey = 'about' | 'shipping' | 'refund' | 'privacy' | 'terms';

interface PolicyOverride {
  titleEn?: string;
  titleBn?: string;
  bodyEn?: string;
  bodyBn?: string;
  updatedAt?: string;
}

interface AdminBrandPoliciesSettingsProps {
  settings: any;
  readOnly?: boolean;
  saving?: boolean;
  onSaveScoped: (patch: Record<string, any>) => Promise<void>;
}

const POLICY_TABS: Array<{ key: PolicyPageKey; labelEn: string; labelBn: string; route: string }> = [
  { key: 'about', labelEn: 'About Us', labelBn: 'আমাদের সম্পর্কে', route: '/about' },
  { key: 'shipping', labelEn: 'Shipping & Delivery', labelBn: 'ডেলিভারি নীতিমালা', route: '/shipping-policy' },
  { key: 'refund', labelEn: 'Refund & Alteration', labelBn: 'রিফান্ড ও অলটারেশন', route: '/refund-policy' },
  { key: 'privacy', labelEn: 'Privacy Policy', labelBn: 'গোপনীয়তা নীতি', route: '/privacy-policy' },
  { key: 'terms', labelEn: 'Terms of Service', labelBn: 'ব্যবহারের শর্তাবলি', route: '/terms' }
];

export const AdminBrandPoliciesSettings: React.FC<AdminBrandPoliciesSettingsProps> = ({
  settings,
  readOnly = false,
  saving = false,
  onSaveScoped
}) => {
  const { t } = useTailor();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [brandLogoUrl, setBrandLogoUrl] = useState<string>(settings?.brandLogoUrl || '');
  const [uploadingLogo, setUploadingLogo] = useState(false);

  const [socialLinks, setSocialLinks] = useState({
    facebook: settings?.socialLinks?.facebook || '',
    instagram: settings?.socialLinks?.instagram || '',
    youtube: settings?.socialLinks?.youtube || '',
    tiktok: settings?.socialLinks?.tiktok || ''
  });

  const [policyPages, setPolicyPages] = useState<Record<PolicyPageKey, PolicyOverride>>(() => ({
    about: { ...(settings?.policyPages?.about || {}) },
    shipping: { ...(settings?.policyPages?.shipping || {}) },
    refund: { ...(settings?.policyPages?.refund || {}) },
    privacy: { ...(settings?.policyPages?.privacy || {}) },
    terms: { ...(settings?.policyPages?.terms || {}) }
  }));

  const [activePolicyKey, setActivePolicyKey] = useState<PolicyPageKey>('about');

  const isDirty = useMemo(() => {
    const initial = JSON.stringify({
      brandLogoUrl: settings?.brandLogoUrl || '',
      socialLinks: {
        facebook: settings?.socialLinks?.facebook || '',
        instagram: settings?.socialLinks?.instagram || '',
        youtube: settings?.socialLinks?.youtube || '',
        tiktok: settings?.socialLinks?.tiktok || ''
      },
      policyPages: {
        about: settings?.policyPages?.about || {},
        shipping: settings?.policyPages?.shipping || {},
        refund: settings?.policyPages?.refund || {},
        privacy: settings?.policyPages?.privacy || {},
        terms: settings?.policyPages?.terms || {}
      }
    });
    const current = JSON.stringify({
      brandLogoUrl,
      socialLinks,
      policyPages
    });
    return initial !== current;
  }, [settings, brandLogoUrl, socialLinks, policyPages]);

  const handleUploadLogo = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || readOnly) return;
    setUploadingLogo(true);
    try {
      const res = await uploadApi.uploadImage(file);
      if (res?.url) {
        setBrandLogoUrl(res.url);
        toast.success(t('Logo uploaded! Click Save to publish.', 'লোগো আপলোড হয়েছে! লাইভ করতে সংরক্ষণ করুন।'));
      }
    } catch (err: any) {
      toast.error(err?.message || t('Logo upload failed', 'লোগো আপলোড করা যায়নি'));
    } finally {
      setUploadingLogo(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const updatePolicyField = (field: keyof PolicyOverride, value: string) => {
    setPolicyPages((prev) => ({
      ...prev,
      [activePolicyKey]: {
        ...(prev[activePolicyKey] || {}),
        [field]: value
      }
    }));
  };

  const handleResetActivePolicy = () => {
    setPolicyPages((prev) => ({
      ...prev,
      [activePolicyKey]: {}
    }));
    toast.info(
      t(
        'Custom content cleared. Default page content will be shown after saving.',
        'কাস্টম লেখা মুছে ফেলা হয়েছে। সংরক্ষণ করলে ডিফল্ট পেজ দেখাবে।'
      )
    );
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (readOnly) return;
    await onSaveScoped({
      brandLogoUrl: brandLogoUrl.trim(),
      socialLinks: {
        facebook: socialLinks.facebook.trim(),
        instagram: socialLinks.instagram.trim(),
        youtube: socialLinks.youtube.trim(),
        tiktok: socialLinks.tiktok.trim()
      },
      policyPages
    });
  };

  const activePolicy = policyPages[activePolicyKey] || {};
  const activeTabMeta = POLICY_TABS.find((p) => p.key === activePolicyKey) || POLICY_TABS[0];

  return (
    <form onSubmit={handleSave} className="space-y-5">
      {/* 1. Brand Logo & Identity */}
      <div className="bg-[#FCFBF8] rounded-2xl border border-[#DCE0E6] p-4 sm:p-5 space-y-4">
        <div>
          <h2 className="text-sm font-bold text-[#0F172A] flex items-center gap-2">
            <ImageIcon className="w-4 h-4 text-[#1E293B]" />
            <span>{t('Brand Logo & Storefront Mark', 'ব্র্যান্ড লোগো ও স্টোরফ্রন্ট আইডেন্টিটি')}</span>
          </h2>
          <p className="text-xs text-[#475569] mt-0.5">
            {t(
              'Displayed in your storefront header and footer. Leave empty to use the default monogram icon.',
              'স্টোরফ্রন্টের হেডার ও ফুটারে প্রদর্শিত হয়। খালি রাখলে ডিফল্ট আইকন দেখাবে।'
            )}
          </p>
        </div>

        <div className="flex flex-col sm:flex-row items-start sm:items-center gap-4">
          <div className="w-20 h-20 rounded-2xl bg-[#F6F4EF] border border-[#DCE0E6] flex items-center justify-center overflow-hidden shrink-0">
            {brandLogoUrl ? (
              <img
                src={brandLogoUrl}
                alt="Brand Logo Preview"
                className="w-full h-full object-contain p-1.5"
              />
            ) : (
              <ImageIcon className="w-7 h-7 text-[#94A3B8]" />
            )}
          </div>

          <div className="flex-1 w-full space-y-2.5 text-xs">
            <input
              type="text"
              disabled={readOnly}
              value={brandLogoUrl}
              onChange={(e) => setBrandLogoUrl(e.target.value)}
              placeholder="https://... or /uploads/logo.png"
              className="w-full min-h-[42px] px-3 py-2 bg-[#F6F4EF] border border-[#C5CBD4] rounded-xl text-[#0F172A] font-mono focus:outline-none focus:bg-white focus:border-[#1E293B] disabled:opacity-65"
            />
            {!readOnly && (
              <div className="flex flex-wrap items-center gap-2">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/svg+xml"
                  onChange={handleUploadLogo}
                  className="hidden"
                />
                <button
                  type="button"
                  disabled={uploadingLogo}
                  onClick={() => fileInputRef.current?.click()}
                  className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-[#EFECE6] hover:bg-[#E2DFD7] text-[#0F172A] border border-[#C5CBD4] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  {uploadingLogo ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Upload className="w-3.5 h-3.5" />
                  )}
                  <span>{t('Upload Logo Image', 'লোগো ছবি আপলোড করুন')}</span>
                </button>
                {brandLogoUrl && (
                  <button
                    type="button"
                    onClick={() => setBrandLogoUrl('')}
                    className="min-h-[38px] px-3 py-1.5 rounded-xl text-rose-700 hover:bg-rose-50 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>{t('Remove', 'সরান')}</span>
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* 2. Social Media Links */}
      <div className="bg-[#FCFBF8] rounded-2xl border border-[#DCE0E6] p-4 sm:p-5 space-y-4">
        <div>
          <h2 className="text-sm font-bold text-[#0F172A] flex items-center gap-2">
            <Share2 className="w-4 h-4 text-[#1E293B]" />
            <span>{t('Social Media Links', 'সোশ্যাল মিডিয়া লিংকসমূহ')}</span>
          </h2>
          <p className="text-xs text-[#475569] mt-0.5">
            {t(
              'Configured links appear automatically in your storefront footer.',
              'এখানে যুক্ত করা লিংকগুলো স্বয়ংক্রিয়ভাবে স্টোরফ্রন্টের ফুটারে দেখাবে।'
            )}
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5 text-xs">
          {[
            { key: 'facebook', label: 'Facebook Page URL', placeholder: 'https://facebook.com/digitaldorji' },
            { key: 'instagram', label: 'Instagram Profile URL', placeholder: 'https://instagram.com/digitaldorji' },
            { key: 'youtube', label: 'YouTube Channel URL', placeholder: 'https://youtube.com/@digitaldorji' },
            { key: 'tiktok', label: 'TikTok Profile URL', placeholder: 'https://tiktok.com/@digitaldorji' }
          ].map((item) => (
            <div key={item.key}>
              <label className="block text-[#0F172A] font-semibold mb-1.5 flex items-center gap-1.5">
                <Globe className="w-3.5 h-3.5 text-[#475569]" />
                <span>{item.label}</span>
              </label>
              <input
                type="url"
                disabled={readOnly}
                value={(socialLinks as any)[item.key]}
                onChange={(e) =>
                  setSocialLinks((prev) => ({ ...prev, [item.key]: e.target.value }))
                }
                placeholder={item.placeholder}
                className="w-full min-h-[42px] px-3 py-2 bg-[#F6F4EF] border border-[#C5CBD4] rounded-xl text-[#0F172A] font-mono focus:outline-none focus:bg-white focus:border-[#1E293B] disabled:opacity-65"
              />
            </div>
          ))}
        </div>
      </div>

      {/* 3. Policy & Info Page Editor */}
      <div className="bg-[#FCFBF8] rounded-2xl border border-[#DCE0E6] p-4 sm:p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-[#0F172A] flex items-center gap-2">
              <FileText className="w-4 h-4 text-[#1E293B]" />
              <span>{t('Policy & Info Pages Editor', 'নীতিমালা ও তথ্য পেজ এডিটর')}</span>
            </h2>
            <p className="text-xs text-[#475569] mt-0.5">
              {t(
                'Customize any storefront info page in English and Bangla. Leave fields blank to keep the built-in default content.',
                'ইংরেজি ও বাংলায় যেকোনো নীতিমালা বা তথ্য পেজের লেখা পরিবর্তন করুন। খালি রাখলে ডিফল্ট লেখা দেখাবে।'
              )}
            </p>
          </div>
          <a
            href={activeTabMeta.route}
            target="_blank"
            rel="noopener noreferrer"
            className="self-start sm:self-auto min-h-[34px] px-3 py-1.5 rounded-lg bg-[#F6F4EF] hover:bg-[#EFECE6] border border-[#DCE0E6] text-xs font-semibold text-[#1E293B] inline-flex items-center gap-1.5"
          >
            <span>{t('View Live Page', 'লাইভ পেজ দেখুন')}</span>
            <ExternalLink className="w-3.5 h-3.5" />
          </a>
        </div>

        {/* Policy Selector Tabs */}
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1">
          {POLICY_TABS.map((tab) => {
            const active = activePolicyKey === tab.key;
            const hasCustom = Boolean(
              policyPages[tab.key]?.bodyEn?.trim() || policyPages[tab.key]?.bodyBn?.trim()
            );
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => setActivePolicyKey(tab.key)}
                className={`min-h-[38px] px-3.5 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap flex items-center gap-1.5 cursor-pointer transition-colors ${
                  active
                    ? 'bg-[#1E293B] text-[#FCFBF8]'
                    : 'bg-[#F6F4EF] text-[#334155] hover:bg-[#EFECE6]'
                }`}
              >
                <span>{t(tab.labelEn, tab.labelBn)}</span>
                {hasCustom && (
                  <span
                    className={`w-1.5 h-1.5 rounded-full ${
                      active ? 'bg-emerald-300' : 'bg-emerald-600'
                    }`}
                  />
                )}
              </button>
            );
          })}
        </div>

        {/* Bilingual Editor Fields */}
        <div className="p-4 rounded-xl bg-[#F6F4EF] border border-[#DCE0E6] space-y-4 text-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="font-bold text-[#0F172A]">
              {t(activeTabMeta.labelEn, activeTabMeta.labelBn)}
            </span>
            {!readOnly && (activePolicy.titleEn || activePolicy.titleBn || activePolicy.bodyEn || activePolicy.bodyBn) && (
              <button
                type="button"
                onClick={handleResetActivePolicy}
                className="min-h-[32px] px-2.5 py-1 rounded-lg bg-[#FCFBF8] hover:bg-[#EFECE6] border border-[#C5CBD4] text-[#334155] text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
                <span>{t('Reset to Default', 'ডিফল্টে ফিরুন')}</span>
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="space-y-2.5">
              <div>
                <label className="block font-semibold text-[#334155] mb-1">
                  {t('Page Title (English)', 'পেজ শিরোনাম (ইংরেজি)')}
                </label>
                <input
                  type="text"
                  disabled={readOnly}
                  value={activePolicy.titleEn || ''}
                  onChange={(e) => updatePolicyField('titleEn', e.target.value)}
                  placeholder={activeTabMeta.labelEn}
                  className="w-full min-h-[40px] px-3 py-2 rounded-xl bg-white border border-[#C5CBD4] text-[#0F172A] focus:outline-none focus:border-[#1E293B] disabled:opacity-65"
                />
              </div>
              <div>
                <label className="block font-semibold text-[#334155] mb-1">
                  {t('Page Content (English)', 'পেজের বিবরণ (ইংরেজি)')}
                </label>
                <textarea
                  rows={8}
                  disabled={readOnly}
                  value={activePolicy.bodyEn || ''}
                  onChange={(e) => updatePolicyField('bodyEn', e.target.value)}
                  placeholder={t(
                    'Leave blank to use default English content. Separate paragraphs with a blank line.',
                    'ডিফল্ট ইংরেজি লেখা রাখতে খালি রাখুন। প্রতিটি অনুচ্ছেদ আলাদা লাইনে লিখুন।'
                  )}
                  className="w-full p-3 rounded-xl bg-white border border-[#C5CBD4] text-[#0F172A] leading-relaxed focus:outline-none focus:border-[#1E293B] disabled:opacity-65"
                />
              </div>
            </div>

            <div className="space-y-2.5">
              <div>
                <label className="block font-semibold text-[#334155] mb-1">
                  {t('Page Title (Bangla)', 'পেজ শিরোনাম (বাংলা)')}
                </label>
                <input
                  type="text"
                  disabled={readOnly}
                  value={activePolicy.titleBn || ''}
                  onChange={(e) => updatePolicyField('titleBn', e.target.value)}
                  placeholder={activeTabMeta.labelBn}
                  className="w-full min-h-[40px] px-3 py-2 rounded-xl bg-white border border-[#C5CBD4] text-[#0F172A] font-bengali focus:outline-none focus:border-[#1E293B] disabled:opacity-65"
                />
              </div>
              <div>
                <label className="block font-semibold text-[#334155] mb-1">
                  {t('Page Content (Bangla)', 'পেজের বিবরণ (বাংলা)')}
                </label>
                <textarea
                  rows={8}
                  disabled={readOnly}
                  value={activePolicy.bodyBn || ''}
                  onChange={(e) => updatePolicyField('bodyBn', e.target.value)}
                  placeholder={t(
                    'Leave blank to use default Bangla content. Separate paragraphs with a blank line.',
                    'ডিফল্ট বাংলা লেখা রাখতে খালি রাখুন। প্রতিটি অনুচ্ছেদ আলাদা লাইনে লিখুন।'
                  )}
                  className="w-full p-3 rounded-xl bg-white border border-[#C5CBD4] text-[#0F172A] font-bengali leading-relaxed focus:outline-none focus:border-[#1E293B] disabled:opacity-65"
                />
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Save Bar */}
      {!readOnly && (
        <div className="flex justify-end">
          <button
            type="submit"
            disabled={saving || !isDirty}
            className="min-h-[44px] px-5 py-2.5 bg-[#1E293B] hover:bg-[#0F172A] text-[#FCFBF8] rounded-xl text-xs sm:text-sm font-semibold inline-flex items-center gap-2 cursor-pointer disabled:opacity-50 transition-colors"
          >
            <Save className="w-4 h-4" />
            <span>
              {saving
                ? t('Saving...', 'সংরক্ষণ হচ্ছে...')
                : t('Save Brand, Social & Policies', 'ব্র্যান্ড, সোশ্যাল ও নীতিমালা সংরক্ষণ করুন')}
            </span>
          </button>
        </div>
      )}
    </form>
  );
};
