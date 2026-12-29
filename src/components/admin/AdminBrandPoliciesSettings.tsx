import React, { useEffect, useMemo, useRef, useState } from 'react';
import { uploadApi } from '../../services/api';
import { useTailor } from '../../context/TailorContext';
import { toast } from 'sonner';
import {
  buildDefaultPolicyContent,
  PolicyPageKey,
  toBanglaNumber,
} from '../../utils/defaultPolicyContent';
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
  Globe,
  Scissors,
  AlertCircle,
  ChevronDown,
  ChevronUp,
  Eye,
  Pencil,
  FileDown,
  Undo2,
  Check,
} from 'lucide-react';

interface PolicyOverride {
  titleEn: string;
  titleBn: string;
  bodyEn: string;
  bodyBn: string;
}

type SocialKey = 'facebook' | 'instagram' | 'youtube' | 'tiktok';

interface AdminBrandPoliciesSettingsProps {
  settings: any;
  readOnly?: boolean;
  saving?: boolean;
  onSaveScoped: (patch: Record<string, any>) => Promise<void>;
  onDirtyChange?: (dirty: boolean) => void;
}

const POLICY_TABS: Array<{
  key: PolicyPageKey;
  labelEn: string;
  labelBn: string;
  route: string;
}> = [
  { key: 'about', labelEn: 'About Us', labelBn: 'আমাদের সম্পর্কে', route: '/about' },
  { key: 'shipping', labelEn: 'Shipping & Delivery', labelBn: 'ডেলিভারি নীতিমালা', route: '/shipping-policy' },
  { key: 'refund', labelEn: 'Refund & Alteration', labelBn: 'রিফান্ড ও অলটারেশন', route: '/refund-policy' },
  { key: 'privacy', labelEn: 'Privacy Policy', labelBn: 'গোপনীয়তা নীতি', route: '/privacy-policy' },
  { key: 'terms', labelEn: 'Terms of Service', labelBn: 'ব্যবহারের শর্তাবলি', route: '/terms' },
];

const SOCIAL_FIELDS: Array<{
  key: SocialKey;
  labelEn: string;
  labelBn: string;
  shortEn: string;
  shortBn: string;
  placeholder: string;
}> = [
  {
    key: 'facebook',
    labelEn: 'Facebook Page URL',
    labelBn: 'ফেসবুক পেজ লিংক',
    shortEn: 'Facebook',
    shortBn: 'ফেসবুক',
    placeholder: 'facebook.com/yourshop',
  },
  {
    key: 'instagram',
    labelEn: 'Instagram Profile URL',
    labelBn: 'ইনস্টাগ্রাম প্রোফাইল',
    shortEn: 'Instagram',
    shortBn: 'ইনস্টাগ্রাম',
    placeholder: 'instagram.com/yourshop',
  },
  {
    key: 'youtube',
    labelEn: 'YouTube Channel URL',
    labelBn: 'ইউটিউব চ্যানেল',
    shortEn: 'YouTube',
    shortBn: 'ইউটিউব',
    placeholder: 'youtube.com/@yourshop',
  },
  {
    key: 'tiktok',
    labelEn: 'TikTok Profile URL',
    labelBn: 'টিকটক প্রোফাইল',
    shortEn: 'TikTok',
    shortBn: 'টিকটক',
    placeholder: 'tiktok.com/@yourshop',
  },
];

const MAX_POLICY_BODY_CHARS = 12000;
const MAX_POLICY_TITLE_CHARS = 160;

function normalizePolicyEntry(raw: any): PolicyOverride {
  return {
    titleEn: String(raw?.titleEn || ''),
    titleBn: String(raw?.titleBn || ''),
    bodyEn: String(raw?.bodyEn || ''),
    bodyBn: String(raw?.bodyBn || ''),
  };
}

function buildNormalizedBrandState(src: any) {
  return {
    brandLogoUrl: String(src?.brandLogoUrl || '').trim(),
    socialLinks: {
      facebook: String(src?.socialLinks?.facebook || '').trim(),
      instagram: String(src?.socialLinks?.instagram || '').trim(),
      youtube: String(src?.socialLinks?.youtube || '').trim(),
      tiktok: String(src?.socialLinks?.tiktok || '').trim(),
    },
    policyPages: {
      about: {
        titleEn: String(src?.policyPages?.about?.titleEn || '').trim(),
        titleBn: String(src?.policyPages?.about?.titleBn || '').trim(),
        bodyEn: String(src?.policyPages?.about?.bodyEn || '').trim(),
        bodyBn: String(src?.policyPages?.about?.bodyBn || '').trim(),
      },
      shipping: {
        titleEn: String(src?.policyPages?.shipping?.titleEn || '').trim(),
        titleBn: String(src?.policyPages?.shipping?.titleBn || '').trim(),
        bodyEn: String(src?.policyPages?.shipping?.bodyEn || '').trim(),
        bodyBn: String(src?.policyPages?.shipping?.bodyBn || '').trim(),
      },
      refund: {
        titleEn: String(src?.policyPages?.refund?.titleEn || '').trim(),
        titleBn: String(src?.policyPages?.refund?.titleBn || '').trim(),
        bodyEn: String(src?.policyPages?.refund?.bodyEn || '').trim(),
        bodyBn: String(src?.policyPages?.refund?.bodyBn || '').trim(),
      },
      privacy: {
        titleEn: String(src?.policyPages?.privacy?.titleEn || '').trim(),
        titleBn: String(src?.policyPages?.privacy?.titleBn || '').trim(),
        bodyEn: String(src?.policyPages?.privacy?.bodyEn || '').trim(),
        bodyBn: String(src?.policyPages?.privacy?.bodyBn || '').trim(),
      },
      terms: {
        titleEn: String(src?.policyPages?.terms?.titleEn || '').trim(),
        titleBn: String(src?.policyPages?.terms?.titleBn || '').trim(),
        bodyEn: String(src?.policyPages?.terms?.bodyEn || '').trim(),
        bodyBn: String(src?.policyPages?.terms?.bodyBn || '').trim(),
      },
    },
  };
}

function validateBrandLogoUrl(raw: string): {
  valid: boolean;
  errorEn?: string;
  errorBn?: string;
} {
  const trimmed = raw.trim();
  if (!trimmed) return { valid: true };
  if (trimmed.length > 500 || /\s/.test(trimmed)) {
    return {
      valid: false,
      errorEn: 'Logo URL cannot contain spaces or exceed 500 characters.',
      errorBn: 'লোগোর লিংকে ফাঁকা জায়গা থাকতে পারবে না।',
    };
  }
  if (trimmed.startsWith('/uploads/')) {
    if (trimmed.includes('..') || trimmed.includes('\\')) {
      return {
        valid: false,
        errorEn: 'Invalid uploaded image path.',
        errorBn: 'আপলোড করা ছবির পথটি সঠিক নয়।',
      };
    }
    return { valid: true };
  }
  try {
    const parsed = new URL(trimmed);
    const host = parsed.hostname.toLowerCase();
    const isUnsafeHost =
      !host.includes('.') ||
      host === 'localhost' ||
      host.startsWith('127.') ||
      host === '0.0.0.0' ||
      host.endsWith('.local');
    if ((parsed.protocol === 'https:' || parsed.protocol === 'http:') && !isUnsafeHost) {
      return { valid: true };
    }
  } catch {
    // Fall through to invalid error
  }
  return {
    valid: false,
    errorEn: 'Enter a valid https:// image link or upload a PNG/JPG/WebP logo.',
    errorBn: 'সঠিক https:// ছবির লিংক দিন অথবা PNG/JPG/WebP লোগো আপলোড করুন।',
  };
}

function normalizeAndValidateSocialUrl(raw: string): {
  valid: boolean;
  normalized: string;
  errorEn?: string;
  errorBn?: string;
} {
  const trimmed = raw.trim();
  if (!trimmed) return { valid: true, normalized: '' };
  if (trimmed.length > 500 || /\s/.test(trimmed)) {
    return {
      valid: false,
      normalized: trimmed,
      errorEn: 'Link cannot contain spaces.',
      errorBn: 'লিংকের ভেতর কোনো ফাঁকা জায়গা রাখা যাবে না।',
    };
  }

  const schemeMatch = trimmed.match(/^([a-zA-Z][a-zA-Z0-9+.-]*):/);
  if (schemeMatch) {
    const proto = schemeMatch[1].toLowerCase();
    if (proto !== 'http' && proto !== 'https') {
      return {
        valid: false,
        normalized: trimmed,
        errorEn: 'Only http:// or https:// web links are allowed.',
        errorBn: 'শুধুমাত্র http:// বা https:// ওয়েব লিংক ব্যবহার করুন।',
      };
    }
  }

  const candidate = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const parsed = new URL(candidate);
    const host = parsed.hostname.toLowerCase();
    const isUnsafeHost =
      !host.includes('.') ||
      host === 'localhost' ||
      host.startsWith('127.') ||
      host === '0.0.0.0' ||
      host.endsWith('.local');
    if ((parsed.protocol === 'https:' || parsed.protocol === 'http:') && !isUnsafeHost) {
      return { valid: true, normalized: candidate };
    }
  } catch {
    // Fall through to error
  }

  return {
    valid: false,
    normalized: trimmed,
    errorEn: 'Enter a valid website link (e.g. facebook.com/yourshop).',
    errorBn: 'সঠিক ওয়েবসাইট লিংক দিন (যেমন: facebook.com/yourshop)।',
  };
}

export const AdminBrandPoliciesSettings: React.FC<AdminBrandPoliciesSettingsProps> = ({
  settings,
  readOnly = false,
  saving = false,
  onSaveScoped,
  onDirtyChange,
}) => {
  const { t, lang } = useTailor();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [brandLogoUrl, setBrandLogoUrl] = useState<string>(settings?.brandLogoUrl || '');
  const [logoLoadError, setLogoLoadError] = useState(false);
  const [uploadingLogo, setUploadingLogo] = useState(false);

  const [socialLinks, setSocialLinks] = useState<Record<SocialKey, string>>({
    facebook: settings?.socialLinks?.facebook || '',
    instagram: settings?.socialLinks?.instagram || '',
    youtube: settings?.socialLinks?.youtube || '',
    tiktok: settings?.socialLinks?.tiktok || '',
  });
  const [socialExpanded, setSocialExpanded] = useState(false);

  const [policyPages, setPolicyPages] = useState<Record<PolicyPageKey, PolicyOverride>>(() => ({
    about: normalizePolicyEntry(settings?.policyPages?.about),
    shipping: normalizePolicyEntry(settings?.policyPages?.shipping),
    refund: normalizePolicyEntry(settings?.policyPages?.refund),
    privacy: normalizePolicyEntry(settings?.policyPages?.privacy),
    terms: normalizePolicyEntry(settings?.policyPages?.terms),
  }));

  const [activePolicyKey, setActivePolicyKey] = useState<PolicyPageKey>('about');
  const [editorLang, setEditorLang] = useState<'bn' | 'en'>('bn');
  const [editorMode, setEditorMode] = useState<'edit' | 'preview'>('edit');
  const [confirmResetPolicy, setConfirmResetPolicy] = useState(false);
  const [confirmLoadDefault, setConfirmLoadDefault] = useState(false);

  const serverSnapshot = useMemo(() => buildNormalizedBrandState(settings), [settings]);
  const serverSnapshotKey = useMemo(() => JSON.stringify(serverSnapshot), [serverSnapshot]);

  // Resync local form whenever server settings update externally (save, backup restore, etc.)
  useEffect(() => {
    setBrandLogoUrl(serverSnapshot.brandLogoUrl);
    setLogoLoadError(false);
    setSocialLinks({ ...serverSnapshot.socialLinks });
    setPolicyPages({
      about: { ...serverSnapshot.policyPages.about },
      shipping: { ...serverSnapshot.policyPages.shipping },
      refund: { ...serverSnapshot.policyPages.refund },
      privacy: { ...serverSnapshot.policyPages.privacy },
      terms: { ...serverSnapshot.policyPages.terms },
    });
    setConfirmResetPolicy(false);
    setConfirmLoadDefault(false);
  }, [serverSnapshotKey]);

  // Reset image load error whenever logo URL changes
  useEffect(() => {
    setLogoLoadError(false);
  }, [brandLogoUrl]);

  // Clear inline confirmations when switching policy tabs
  useEffect(() => {
    setConfirmResetPolicy(false);
    setConfirmLoadDefault(false);
  }, [activePolicyKey]);

  const currentSnapshotKey = useMemo(
    () =>
      JSON.stringify(
        buildNormalizedBrandState({
          brandLogoUrl,
          socialLinks,
          policyPages,
        })
      ),
    [brandLogoUrl, socialLinks, policyPages]
  );

  const isDirty = currentSnapshotKey !== serverSnapshotKey;

  useEffect(() => {
    onDirtyChange?.(isDirty);
  }, [isDirty, onDirtyChange]);

  useEffect(() => {
    return () => {
      onDirtyChange?.(false);
    };
  }, [onDirtyChange]);

  const logoValidation = useMemo(() => validateBrandLogoUrl(brandLogoUrl), [brandLogoUrl]);

  const socialValidations = useMemo(() => {
    return {
      facebook: normalizeAndValidateSocialUrl(socialLinks.facebook),
      instagram: normalizeAndValidateSocialUrl(socialLinks.instagram),
      youtube: normalizeAndValidateSocialUrl(socialLinks.youtube),
      tiktok: normalizeAndValidateSocialUrl(socialLinks.tiktok),
    };
  }, [socialLinks]);

  const hasSocialErrors = useMemo(
    () => SOCIAL_FIELDS.some((f) => !socialValidations[f.key].valid),
    [socialValidations]
  );

  const hasFormErrors = !logoValidation.valid || hasSocialErrors;

  const configuredSocialSummary = useMemo(() => {
    const activeItems = SOCIAL_FIELDS.filter((f) => Boolean(socialLinks[f.key].trim()));
    return {
      count: activeItems.length,
      namesEn: activeItems.map((f) => f.shortEn),
      namesBn: activeItems.map((f) => f.shortBn),
    };
  }, [socialLinks]);

  const activePolicy = policyPages[activePolicyKey];
  const activeTabMeta = POLICY_TABS.find((p) => p.key === activePolicyKey) || POLICY_TABS[0];
  const activePolicyHasAnyContent = Boolean(
    activePolicy.titleEn.trim() ||
      activePolicy.titleBn.trim() ||
      activePolicy.bodyEn.trim() ||
      activePolicy.bodyBn.trim()
  );

  const liveDefaultForActive = useMemo(
    () => buildDefaultPolicyContent(activePolicyKey, settings),
    [activePolicyKey, settings]
  );

  const handleUploadLogo = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || readOnly) return;

    const allowedTypes = ['image/png', 'image/jpeg', 'image/webp', 'image/gif'];
    if (!allowedTypes.includes(file.type)) {
      toast.error(
        t(
          'Please choose a PNG, JPG, WebP, or GIF image.',
          'অনুগ্রহ করে PNG, JPG, WebP বা GIF ছবি নির্বাচন করুন।'
        )
      );
      if (fileInputRef.current) fileInputRef.current.value = '';
      return;
    }

    setUploadingLogo(true);
    try {
      const res = await uploadApi.uploadImage(file);
      if (res?.url) {
        setBrandLogoUrl(res.url);
        setLogoLoadError(false);
        toast.success(
          t('Logo uploaded! Click Save to publish.', 'লোগো আপলোড হয়েছে! লাইভ করতে সংরক্ষণ করুন।')
        );
      }
    } catch (err: any) {
      toast.error(err?.message || t('Logo upload failed', 'লোগো আপলোড করা যায়নি'));
    } finally {
      setUploadingLogo(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleSocialBlur = (key: SocialKey) => {
    const raw = socialLinks[key];
    if (!raw.trim()) return;
    const res = normalizeAndValidateSocialUrl(raw);
    if (res.valid && res.normalized !== raw) {
      setSocialLinks((prev) => ({ ...prev, [key]: res.normalized }));
    }
  };

  const updatePolicyField = (field: keyof PolicyOverride, value: string) => {
    setPolicyPages((prev) => ({
      ...prev,
      [activePolicyKey]: {
        ...prev[activePolicyKey],
        [field]: value,
      },
    }));
  };

  const applyDefaultToActivePolicy = () => {
    const generated = buildDefaultPolicyContent(activePolicyKey, settings);
    setPolicyPages((prev) => ({
      ...prev,
      [activePolicyKey]: {
        titleEn: generated.titleEn,
        titleBn: generated.titleBn,
        bodyEn: generated.bodyEn,
        bodyBn: generated.bodyBn,
      },
    }));
    setConfirmLoadDefault(false);
    setEditorMode('edit');
    toast.success(
      t(
        'Default shop text loaded into editor. Edit as needed and save.',
        'দোকানের ডিফল্ট লেখা এডিটরে লোড হয়েছে। প্রয়োজনমতো এডিট করে সংরক্ষণ করুন।'
      )
    );
  };

  const handleRequestLoadDefault = () => {
    if (readOnly) return;
    setConfirmResetPolicy(false);
    if (activePolicyHasAnyContent) {
      setConfirmLoadDefault(true);
      return;
    }
    applyDefaultToActivePolicy();
  };

  const confirmClearActivePolicy = () => {
    setPolicyPages((prev) => ({
      ...prev,
      [activePolicyKey]: { titleEn: '', titleBn: '', bodyEn: '', bodyBn: '' },
    }));
    setConfirmResetPolicy(false);
    toast.info(
      t(
        'Custom content cleared. Default page content will be shown after saving.',
        'কাস্টম লেখা মুছে ফেলা হয়েছে। সংরক্ষণ করলে দোকানের ডিফল্ট পেজ দেখাবে।'
      )
    );
  };

  const handleDiscardChanges = () => {
    setBrandLogoUrl(serverSnapshot.brandLogoUrl);
    setLogoLoadError(false);
    setSocialLinks({ ...serverSnapshot.socialLinks });
    setPolicyPages({
      about: { ...serverSnapshot.policyPages.about },
      shipping: { ...serverSnapshot.policyPages.shipping },
      refund: { ...serverSnapshot.policyPages.refund },
      privacy: { ...serverSnapshot.policyPages.privacy },
      terms: { ...serverSnapshot.policyPages.terms },
    });
    setConfirmResetPolicy(false);
    setConfirmLoadDefault(false);
    toast.info(
      t('Unsaved brand & policy changes discarded', 'ব্র্যান্ড ও নীতিমালার অসংরক্ষিত পরিবর্তন বাতিল হয়েছে')
    );
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (readOnly) return;

    if (!logoValidation.valid) {
      toast.error(t(logoValidation.errorEn || 'Invalid logo URL', logoValidation.errorBn || 'লোগো লিংক সঠিক নয়'));
      return;
    }

    if (hasSocialErrors) {
      setSocialExpanded(true);
      toast.error(
        t(
          'Please fix the highlighted social media link before saving.',
          'সংরক্ষণের আগে লাল চিহ্নিত সোশ্যাল মিডিয়া লিংকটি ঠিক করুন।'
        )
      );
      return;
    }

    const normalizedSocials: Record<SocialKey, string> = {
      facebook: socialValidations.facebook.normalized,
      instagram: socialValidations.instagram.normalized,
      youtube: socialValidations.youtube.normalized,
      tiktok: socialValidations.tiktok.normalized,
    };
    setSocialLinks(normalizedSocials);

    const cleanedPolicies: Record<PolicyPageKey, PolicyOverride> = {
      about: {
        titleEn: policyPages.about.titleEn.trim(),
        titleBn: policyPages.about.titleBn.trim(),
        bodyEn: policyPages.about.bodyEn.trim(),
        bodyBn: policyPages.about.bodyBn.trim(),
      },
      shipping: {
        titleEn: policyPages.shipping.titleEn.trim(),
        titleBn: policyPages.shipping.titleBn.trim(),
        bodyEn: policyPages.shipping.bodyEn.trim(),
        bodyBn: policyPages.shipping.bodyBn.trim(),
      },
      refund: {
        titleEn: policyPages.refund.titleEn.trim(),
        titleBn: policyPages.refund.titleBn.trim(),
        bodyEn: policyPages.refund.bodyEn.trim(),
        bodyBn: policyPages.refund.bodyBn.trim(),
      },
      privacy: {
        titleEn: policyPages.privacy.titleEn.trim(),
        titleBn: policyPages.privacy.titleBn.trim(),
        bodyEn: policyPages.privacy.bodyEn.trim(),
        bodyBn: policyPages.privacy.bodyBn.trim(),
      },
      terms: {
        titleEn: policyPages.terms.titleEn.trim(),
        titleBn: policyPages.terms.titleBn.trim(),
        bodyEn: policyPages.terms.bodyEn.trim(),
        bodyBn: policyPages.terms.bodyBn.trim(),
      },
    };

    await onSaveScoped({
      brandLogoUrl: brandLogoUrl.trim(),
      socialLinks: normalizedSocials,
      policyPages: cleanedPolicies,
    });
  };

  const trimmedLogo = brandLogoUrl.trim();
  const canRenderLogoImg = Boolean(trimmedLogo) && logoValidation.valid && !logoLoadError;
  const shopDisplayName = String(settings?.shopName || '').trim() || 'Digital Dorji BD';

  // Preview content calculation
  const previewIsBn = editorLang === 'bn';
  const customPreviewTitle = (previewIsBn ? activePolicy.titleBn : activePolicy.titleEn).trim();
  const customPreviewBody = (previewIsBn ? activePolicy.bodyBn : activePolicy.bodyEn).trim();
  const isShowingCustomPreview = Boolean(customPreviewBody);
  const previewTitle =
    customPreviewTitle ||
    (previewIsBn ? liveDefaultForActive.titleBn : liveDefaultForActive.titleEn);
  const previewParagraphs = (
    customPreviewBody ||
    (previewIsBn ? liveDefaultForActive.bodyBn : liveDefaultForActive.bodyEn)
  )
    .split(/\n+/)
    .map((p) => p.trim())
    .filter(Boolean);

  const formatCharCount = (count: number) =>
    lang === 'bn'
      ? `${toBanglaNumber(count)} / ${toBanglaNumber(MAX_POLICY_BODY_CHARS)} অক্ষর`
      : `${count.toLocaleString()} / ${MAX_POLICY_BODY_CHARS.toLocaleString()} chars`;

  return (
    <form onSubmit={handleSave} className="space-y-5">
      {/* 1. Brand Logo & Storefront Header/Footer Mini Preview */}
      <div className="bg-[#FCFBF8] rounded-2xl border border-[#DCE0E6] p-4 sm:p-5 space-y-4">
        <div>
          <h2 className="text-sm font-bold text-[#0F172A] flex items-center gap-2">
            <ImageIcon className="w-4 h-4 text-[#1E293B]" />
            <span>{t('Brand Logo & Storefront Identity', 'ব্র্যান্ড লোগো ও স্টোরফ্রন্ট আইডেন্টিটি')}</span>
          </h2>
          <p className="text-xs text-[#475569] mt-0.5">
            {t(
              'Shown in your storefront header and footer. Leave empty to use the default tailoring icon.',
              'স্টোরফ্রন্টের হেডার ও ফুটারে দেখাবে। খালি রাখলে ডিফল্ট কাঁচি আইকন দেখাবে।'
            )}
          </p>
        </div>

        <div className="flex flex-col sm:flex-row items-start sm:items-center gap-4">
          <div className="w-20 h-20 rounded-2xl bg-[#F6F4EF] border border-[#DCE0E6] flex items-center justify-center overflow-hidden shrink-0">
            {canRenderLogoImg ? (
              <img
                src={trimmedLogo}
                alt={t('Brand Logo Preview', 'ব্র্যান্ড লোগো প্রিভিউ')}
                onError={() => setLogoLoadError(true)}
                onLoad={() => setLogoLoadError(false)}
                className="w-full h-full object-contain p-1.5"
              />
            ) : (
              <div className="w-11 h-11 rounded-xl bg-[#1E293B] text-[#FCFBF8] flex items-center justify-center">
                <Scissors className="w-5 h-5" />
              </div>
            )}
          </div>

          <div className="flex-1 w-full space-y-2.5">
            <div>
              <label className="block text-xs font-semibold text-[#0F172A] mb-1">
                {t('Logo Image URL', 'লোগো ছবির লিংক')}
              </label>
              <input
                type="text"
                inputMode="url"
                autoCapitalize="none"
                autoCorrect="off"
                disabled={readOnly}
                value={brandLogoUrl}
                onChange={(e) => setBrandLogoUrl(e.target.value)}
                placeholder="https://... বা /uploads/logo.png"
                className={`w-full min-h-[44px] px-3 py-2 bg-[#F6F4EF] border rounded-xl text-sm sm:text-xs text-[#0F172A] font-mono focus:outline-none focus:bg-white disabled:opacity-65 ${
                  !logoValidation.valid || logoLoadError
                    ? 'border-rose-400 focus:border-rose-600'
                    : 'border-[#C5CBD4] focus:border-[#1E293B]'
                }`}
              />
            </div>

            {(!logoValidation.valid || logoLoadError) && (
              <div className="flex items-start gap-2 px-3 py-2 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600" />
                <span>
                  {!logoValidation.valid
                    ? t(
                        logoValidation.errorEn || 'Invalid logo URL.',
                        logoValidation.errorBn || 'লোগো লিংকটি সঠিক নয়।'
                      )
                    : t(
                        'This image could not be loaded. Upload a new logo or check the link.',
                        'এই ছবির লিংকটি লোড করা যায়নি (ভাঙা ছবি)। নতুন লোগো আপলোড করুন অথবা সঠিক লিংক দিন।'
                      )}
                </span>
              </div>
            )}

            {!readOnly && (
              <div className="flex flex-wrap items-center gap-2">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/gif"
                  onChange={handleUploadLogo}
                  className="hidden"
                />
                <button
                  type="button"
                  disabled={uploadingLogo}
                  onClick={() => fileInputRef.current?.click()}
                  className="min-h-[44px] px-3.5 py-2 rounded-xl bg-[#EFECE6] hover:bg-[#E2DFD7] text-[#0F172A] border border-[#C5CBD4] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                >
                  {uploadingLogo ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Upload className="w-4 h-4" />
                  )}
                  <span>{t('Upload Logo Image', 'লোগো ছবি আপলোড করুন')}</span>
                </button>
                {trimmedLogo && (
                  <button
                    type="button"
                    onClick={() => setBrandLogoUrl('')}
                    className="min-h-[44px] px-3.5 py-2 rounded-xl text-rose-700 hover:bg-rose-50 border border-transparent hover:border-rose-200 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                    <span>{t('Remove', 'লোগো সরান')}</span>
                  </button>
                )}
                <span className="text-[11px] text-[#64748B]">
                  {t('PNG, JPG, WebP, or GIF', 'PNG, JPG, WebP বা GIF ফরম্যাট')}
                </span>
              </div>
            )}
          </div>
        </div>

        {/* Mini Live Storefront Header & Footer Preview */}
        <div className="pt-2 border-t border-[#EFECE6] space-y-2">
          <p className="text-[11px] font-semibold text-[#475569]">
            {t('Storefront Live Preview', 'স্টোরফ্রন্টে যেমন দেখাবে')}
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {/* Light Header Preview */}
            <div className="rounded-xl border border-[#DCE0E6] bg-white p-3 space-y-2">
              <div className="text-[11px] font-medium text-[#64748B]">
                {t('Header (Light)', 'হেডার প্রিভিউ')}
              </div>
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  {canRenderLogoImg ? (
                    <img
                      src={trimmedLogo}
                      alt=""
                      className="w-8 h-8 rounded-lg object-contain bg-[#F6F4EF] border border-[#DCE0E6] p-0.5 shrink-0"
                    />
                  ) : (
                    <div className="w-8 h-8 rounded-lg bg-[#1E293B] text-[#FCFBF8] flex items-center justify-center shrink-0">
                      <Scissors className="w-4 h-4" />
                    </div>
                  )}
                  <span className="text-xs font-bold text-[#0F172A] truncate">
                    {shopDisplayName}
                  </span>
                </div>
                <span className="text-[11px] text-[#64748B] whitespace-nowrap shrink-0">
                  {t('Home · Order', 'হোম · অর্ডার')}
                </span>
              </div>
            </div>

            {/* Dark Footer Preview */}
            <div className="rounded-xl border border-[#1E293B] bg-[#0F172A] p-3 space-y-2">
              <div className="text-[11px] font-medium text-[#94A3B8]">
                {t('Footer (Dark)', 'ফুটার প্রিভিউ')}
              </div>
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  {canRenderLogoImg ? (
                    <img
                      src={trimmedLogo}
                      alt=""
                      className="w-8 h-8 rounded-lg object-contain bg-white/10 border border-white/15 p-0.5 shrink-0"
                    />
                  ) : (
                    <div className="w-8 h-8 rounded-lg bg-white/10 text-[#FCFBF8] flex items-center justify-center shrink-0">
                      <Scissors className="w-4 h-4" />
                    </div>
                  )}
                  <span className="text-xs font-bold text-[#FCFBF8] truncate">
                    {shopDisplayName}
                  </span>
                </div>
                <span className="text-[11px] text-[#CBD5E1] whitespace-nowrap shrink-0 tabular-nums">
                  {configuredSocialSummary.count > 0
                    ? t(
                        `${configuredSocialSummary.count} social`,
                        `${toBanglaNumber(configuredSocialSummary.count)}টি সোশ্যাল`
                      )
                    : t('No links', 'লিংক নেই')}
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* 2. Collapsible Social Media Links Card */}
      <div className="bg-[#FCFBF8] rounded-2xl border border-[#DCE0E6] overflow-hidden">
        <button
          type="button"
          onClick={() => setSocialExpanded((prev) => !prev)}
          aria-expanded={socialExpanded}
          className="w-full min-h-[56px] px-4 sm:px-5 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-[#F6F4EF]/70 transition-colors cursor-pointer"
        >
          <div className="min-w-0">
            <h2 className="text-sm font-bold text-[#0F172A] flex items-center gap-2">
              <Share2 className="w-4 h-4 text-[#1E293B] shrink-0" />
              <span>{t('Social Media Links', 'সোশ্যাল মিডিয়া লিংকসমূহ')}</span>
            </h2>
            <p className="text-xs mt-0.5 truncate">
              {hasSocialErrors ? (
                <span className="text-rose-700 font-semibold">
                  {t('Check invalid link format', 'একটি বা একাধিক লিংক সঠিক নয় — ঠিক করুন')}
                </span>
              ) : configuredSocialSummary.count > 0 ? (
                <span className="text-[#475569] tabular-nums">
                  {t(
                    `${configuredSocialSummary.count} linked · ${configuredSocialSummary.namesEn.join(', ')}`,
                    `${toBanglaNumber(configuredSocialSummary.count)}টি লিংক যুক্ত · ${configuredSocialSummary.namesBn.join(', ')}`
                  )}
                </span>
              ) : (
                <span className="text-[#64748B]">
                  {t(
                    'No social links added yet · Tap to add',
                    'কোনো লিংক যুক্ত নেই · ট্যাপ করে যোগ করুন'
                  )}
                </span>
              )}
            </p>
          </div>
          <span className="w-9 h-9 rounded-xl bg-[#F6F4EF] border border-[#DCE0E6] flex items-center justify-center text-[#334155] shrink-0">
            {socialExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
          </span>
        </button>

        {socialExpanded && (
          <div className="px-4 sm:px-5 pb-5 pt-2 border-t border-[#EFECE6] space-y-3.5">
            <p className="text-xs text-[#475569]">
              {t(
                'Links appear automatically in your storefront footer. Typing a domain like facebook.com/yourshop automatically adds https://.',
                'এখানে যুক্ত লিংকগুলো ফুটারে স্বয়ংক্রিয়ভাবে দেখাবে। শুধু facebook.com/yourshop লিখলেও স্বয়ংক্রিয়ভাবে https:// যুক্ত হবে।'
              )}
            </p>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              {SOCIAL_FIELDS.map((item) => {
                const rawVal = socialLinks[item.key];
                const validation = socialValidations[item.key];
                const canTest = Boolean(rawVal.trim()) && validation.valid;

                return (
                  <div key={item.key} className="space-y-1.5">
                    <label className="block text-xs text-[#0F172A] font-semibold flex items-center gap-1.5">
                      <Globe className="w-3.5 h-3.5 text-[#475569]" />
                      <span>{t(item.labelEn, item.labelBn)}</span>
                    </label>
                    <div className="flex items-stretch gap-2">
                      <input
                        type="text"
                        inputMode="url"
                        autoCapitalize="none"
                        autoCorrect="off"
                        disabled={readOnly}
                        value={rawVal}
                        onChange={(e) =>
                          setSocialLinks((prev) => ({ ...prev, [item.key]: e.target.value }))
                        }
                        onBlur={() => handleSocialBlur(item.key)}
                        placeholder={item.placeholder}
                        className={`flex-1 min-w-0 min-h-[44px] px-3 py-2 bg-[#F6F4EF] border rounded-xl text-sm sm:text-xs text-[#0F172A] font-mono focus:outline-none focus:bg-white disabled:opacity-65 ${
                          !validation.valid
                            ? 'border-rose-400 focus:border-rose-600'
                            : 'border-[#C5CBD4] focus:border-[#1E293B]'
                        }`}
                      />
                      {canTest && (
                        <a
                          href={validation.normalized}
                          target="_blank"
                          rel="noopener noreferrer"
                          title={t('Open link to test', 'লিংক টেস্ট করুন')}
                          className="min-h-[44px] px-3 rounded-xl bg-[#EFECE6] hover:bg-[#E2DFD7] border border-[#C5CBD4] text-[#0F172A] text-xs font-semibold inline-flex items-center justify-center gap-1 shrink-0 whitespace-nowrap"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                          <span>{t('Test', 'টেস্ট')}</span>
                        </a>
                      )}
                    </div>
                    {!validation.valid && (
                      <p className="text-[11px] text-rose-700 font-medium">
                        {t(validation.errorEn || 'Invalid URL', validation.errorBn || 'লিংকটি সঠিক নয়')}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* 3. Mobile-First Policy & Info Pages Editor */}
      <div className="bg-[#FCFBF8] rounded-2xl border border-[#DCE0E6] p-4 sm:p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div>
            <h2 className="text-sm font-bold text-[#0F172A] flex items-center gap-2">
              <FileText className="w-4 h-4 text-[#1E293B]" />
              <span>{t('Policy & Info Pages Editor', 'নীতিমালা ও তথ্য পেজ এডিটর')}</span>
            </h2>
            <p className="text-xs text-[#475569] mt-0.5">
              {t(
                'Built-in pages auto-sync with your live shop details. Customize any page in Bangla or English below.',
                'ডিফল্ট পেজগুলো দোকানের আসল তথ্যের সাথে অটো-সিঙ্ক থাকে। প্রয়োজনে নিচে বাংলা বা ইংরেজিতে কাস্টম লেখা যুক্ত করুন।'
              )}
            </p>
          </div>
          <a
            href={activeTabMeta.route}
            target="_blank"
            rel="noopener noreferrer"
            className="self-start sm:self-auto min-h-[44px] px-3.5 py-2 rounded-xl bg-[#F6F4EF] hover:bg-[#EFECE6] border border-[#DCE0E6] text-xs font-semibold text-[#1E293B] inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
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
                className={`min-h-[44px] px-3.5 py-2 rounded-xl text-xs font-semibold whitespace-nowrap flex items-center gap-1.5 cursor-pointer transition-colors shrink-0 ${
                  active
                    ? 'bg-[#1E293B] text-[#FCFBF8]'
                    : 'bg-[#F6F4EF] text-[#334155] hover:bg-[#EFECE6] border border-[#DCE0E6]'
                }`}
              >
                <span>{t(tab.labelEn, tab.labelBn)}</span>
                {hasCustom && (
                  <span
                    className={`text-[11px] font-medium ${
                      active ? 'text-[#CBD5E1]' : 'text-emerald-700'
                    }`}
                  >
                    · {t('Custom', 'কাস্টম')}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Editor / Preview Container */}
        <div className="p-3.5 sm:p-4 rounded-xl bg-[#F6F4EF] border border-[#DCE0E6] space-y-3.5">
          {/* Toolbar: Edit/Preview toggle + Load Default + Reset */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <div className="inline-flex items-center bg-[#EFECE6] p-1 rounded-xl border border-[#DCE0E6] self-start">
              <button
                type="button"
                onClick={() => setEditorMode('edit')}
                className={`min-h-[40px] px-3.5 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                  editorMode === 'edit'
                    ? 'bg-[#1E293B] text-[#FCFBF8]'
                    : 'text-[#334155] hover:text-[#0F172A]'
                }`}
              >
                <Pencil className="w-3.5 h-3.5" />
                <span>{t('Edit', 'এডিট')}</span>
              </button>
              <button
                type="button"
                onClick={() => setEditorMode('preview')}
                className={`min-h-[40px] px-3.5 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                  editorMode === 'preview'
                    ? 'bg-[#1E293B] text-[#FCFBF8]'
                    : 'text-[#334155] hover:text-[#0F172A]'
                }`}
              >
                <Eye className="w-3.5 h-3.5" />
                <span>{t('Live Preview', 'লাইভ প্রিভিউ')}</span>
              </button>
            </div>

            {!readOnly && (
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleRequestLoadDefault}
                  className="min-h-[44px] px-3.5 py-2 rounded-xl bg-[#FCFBF8] hover:bg-[#EFECE6] border border-[#C5CBD4] text-[#0F172A] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <FileDown className="w-3.5 h-3.5" />
                  <span>{t('Load Default Text', 'ডিফল্ট লেখা লোড করুন')}</span>
                </button>

                {activePolicyHasAnyContent && (
                  <button
                    type="button"
                    onClick={() => {
                      setConfirmLoadDefault(false);
                      setConfirmResetPolicy(true);
                    }}
                    className="min-h-[44px] px-3.5 py-2 rounded-xl bg-[#FCFBF8] hover:bg-rose-50 border border-[#C5CBD4] hover:border-rose-300 text-[#334155] hover:text-rose-700 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>{t('Reset to Default', 'ডিফল্টে ফিরুন')}</span>
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Inline confirmation: Load default text over existing custom text */}
          {confirmLoadDefault && (
            <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs">
              <div className="flex items-start gap-2 text-amber-950 font-medium">
                <AlertCircle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                <span>
                  {t(
                    'Replace your current text in this page with the live shop default text?',
                    'এই পেজের বর্তমান লেখা বদলে দোকানের লাইভ ডিফল্ট লেখা বসাবেন?'
                  )}
                </span>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={applyDefaultToActivePolicy}
                  className="min-h-[44px] px-3.5 py-2 rounded-xl bg-[#1E293B] text-[#FCFBF8] text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>{t('Yes, Load', 'হ্যাঁ, লোড করুন')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmLoadDefault(false)}
                  className="min-h-[44px] px-3.5 py-2 rounded-xl bg-white border border-[#C5CBD4] text-[#334155] text-xs font-semibold cursor-pointer"
                >
                  {t('Cancel', 'বাতিল')}
                </button>
              </div>
            </div>
          )}

          {/* Inline confirmation: Reset policy override back to built-in default */}
          {confirmResetPolicy && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs">
              <div className="flex items-start gap-2 text-rose-900 font-medium">
                <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                <span>
                  {t(
                    'Clear custom text for this page and revert to the auto-synced default page?',
                    'এই পেজের কাস্টম লেখা মুছে দিয়ে অটো-সিঙ্ক ডিফল্ট পেজে ফিরে যাবেন?'
                  )}
                </span>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={confirmClearActivePolicy}
                  className="min-h-[44px] px-3.5 py-2 rounded-xl bg-rose-700 hover:bg-rose-800 text-white text-xs font-semibold cursor-pointer"
                >
                  {t('Yes, Clear', 'হ্যাঁ, মুছুন')}
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmResetPolicy(false)}
                  className="min-h-[44px] px-3.5 py-2 rounded-xl bg-white border border-[#C5CBD4] text-[#334155] text-xs font-semibold cursor-pointer"
                >
                  {t('Keep', 'থাকুক')}
                </button>
              </div>
            </div>
          )}

          {/* Language Switcher: Always visible on mobile; also visible on desktop in Preview mode */}
          <div
            className={`grid grid-cols-2 gap-1.5 bg-[#EFECE6] p-1 rounded-xl border border-[#DCE0E6] ${
              editorMode === 'edit' ? 'lg:hidden' : 'max-w-xs'
            }`}
          >
            <button
              type="button"
              onClick={() => setEditorLang('bn')}
              className={`min-h-[44px] px-3 py-2 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                editorLang === 'bn'
                  ? 'bg-[#FCFBF8] text-[#0F172A] border border-[#C5CBD4]'
                  : 'text-[#475569] hover:text-[#0F172A]'
              }`}
            >
              <span>বাংলা</span>
              {activePolicy.bodyBn.trim() && (
                <span className="text-[11px] text-emerald-700 font-medium"> · কাস্টম</span>
              )}
            </button>
            <button
              type="button"
              onClick={() => setEditorLang('en')}
              className={`min-h-[44px] px-3 py-2 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                editorLang === 'en'
                  ? 'bg-[#FCFBF8] text-[#0F172A] border border-[#C5CBD4]'
                  : 'text-[#475569] hover:text-[#0F172A]'
              }`}
            >
              <span>English</span>
              {activePolicy.bodyEn.trim() && (
                <span className="text-[11px] text-emerald-700 font-medium">
                  {' '}
                  · {t('Custom', 'কাস্টম')}
                </span>
              )}
            </button>
          </div>

          {editorMode === 'preview' ? (
            /* In-App Live Preview Pane */
            <div className="rounded-xl bg-[#FCFBF8] border border-[#DCE0E6] p-4 sm:p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-[#EFECE6]">
                <span className="text-[11px] font-semibold text-[#475569]">
                  {isShowingCustomPreview
                    ? t('Custom text preview', 'আপনার কাস্টম লেখার প্রিভিউ')
                    : t(
                        'Live default page preview (auto-synced with shop info)',
                        'ডিফল্ট পেজের প্রিভিউ (দোকানের আসল তথ্যের সাথে অটো-সিঙ্ক)'
                      )}
                </span>
                <span className="text-[11px] text-[#64748B] font-mono">{activeTabMeta.route}</span>
              </div>

              <h3
                className={`text-base sm:text-lg font-bold text-[#0F172A] ${
                  previewIsBn ? 'font-bengali' : 'font-serif-title'
                }`}
              >
                {previewTitle}
              </h3>

              <div
                className={`space-y-3 text-sm text-[#334155] leading-relaxed ${
                  previewIsBn ? 'font-bengali' : ''
                }`}
              >
                {previewParagraphs.map((para, idx) => (
                  <p key={idx} className="whitespace-pre-line">
                    {para}
                  </p>
                ))}
              </div>
            </div>
          ) : (
            /* Bilingual Editor Fields: 1 language tab on mobile, side-by-side on desktop */
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {/* Bangla Column */}
              <div className={`space-y-3 ${editorLang === 'bn' ? 'block' : 'hidden lg:block'}`}>
                <div>
                  <label className="block text-xs font-semibold text-[#334155] mb-1.5">
                    {t('Page Title (Bangla)', 'পেজ শিরোনাম (বাংলা)')}
                  </label>
                  <input
                    type="text"
                    maxLength={MAX_POLICY_TITLE_CHARS}
                    disabled={readOnly}
                    value={activePolicy.titleBn}
                    onChange={(e) => updatePolicyField('titleBn', e.target.value)}
                    placeholder={liveDefaultForActive.titleBn}
                    className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-white border border-[#C5CBD4] text-sm sm:text-xs text-[#0F172A] font-bengali focus:outline-none focus:border-[#1E293B] disabled:opacity-65"
                  />
                </div>
                <div>
                  <div className="flex items-center justify-between gap-2 mb-1.5">
                    <label className="text-xs font-semibold text-[#334155]">
                      {t('Page Content (Bangla)', 'পেজের বিবরণ (বাংলা)')}
                    </label>
                    <span className="text-[11px] text-[#64748B] tabular-nums">
                      {formatCharCount(activePolicy.bodyBn.length)}
                    </span>
                  </div>
                  <textarea
                    rows={8}
                    maxLength={MAX_POLICY_BODY_CHARS}
                    disabled={readOnly}
                    value={activePolicy.bodyBn}
                    onChange={(e) => updatePolicyField('bodyBn', e.target.value)}
                    placeholder={t(
                      'Leave blank to show the auto-synced Bangla default page. Separate paragraphs with a blank line.',
                      'খালি রাখলে দোকানের অটো-সিঙ্ক বাংলা ডিফল্ট পেজ দেখাবে। প্রতিটি অনুচ্ছেদ আলাদা লাইনে লিখুন।'
                    )}
                    className="w-full p-3 rounded-xl bg-white border border-[#C5CBD4] text-sm sm:text-xs text-[#0F172A] font-bengali leading-relaxed focus:outline-none focus:border-[#1E293B] disabled:opacity-65"
                  />
                </div>
              </div>

              {/* English Column */}
              <div className={`space-y-3 ${editorLang === 'en' ? 'block' : 'hidden lg:block'}`}>
                <div>
                  <label className="block text-xs font-semibold text-[#334155] mb-1.5">
                    {t('Page Title (English)', 'পেজ শিরোনাম (ইংরেজি)')}
                  </label>
                  <input
                    type="text"
                    maxLength={MAX_POLICY_TITLE_CHARS}
                    disabled={readOnly}
                    value={activePolicy.titleEn}
                    onChange={(e) => updatePolicyField('titleEn', e.target.value)}
                    placeholder={liveDefaultForActive.titleEn}
                    className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-white border border-[#C5CBD4] text-sm sm:text-xs text-[#0F172A] focus:outline-none focus:border-[#1E293B] disabled:opacity-65"
                  />
                </div>
                <div>
                  <div className="flex items-center justify-between gap-2 mb-1.5">
                    <label className="text-xs font-semibold text-[#334155]">
                      {t('Page Content (English)', 'পেজের বিবরণ (ইংরেজি)')}
                    </label>
                    <span className="text-[11px] text-[#64748B] tabular-nums">
                      {formatCharCount(activePolicy.bodyEn.length)}
                    </span>
                  </div>
                  <textarea
                    rows={8}
                    maxLength={MAX_POLICY_BODY_CHARS}
                    disabled={readOnly}
                    value={activePolicy.bodyEn}
                    onChange={(e) => updatePolicyField('bodyEn', e.target.value)}
                    placeholder={t(
                      'Leave blank to show the auto-synced English default page. Separate paragraphs with a blank line.',
                      'খালি রাখলে দোকানের অটো-সিঙ্ক ইংরেজি ডিফল্ট পেজ দেখাবে। প্রতিটি অনুচ্ছেদ আলাদা লাইনে লিখুন।'
                    )}
                    className="w-full p-3 rounded-xl bg-white border border-[#C5CBD4] text-sm sm:text-xs text-[#0F172A] leading-relaxed focus:outline-none focus:border-[#1E293B] disabled:opacity-65"
                  />
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Sticky Bottom Save & Discard Bar */}
      {!readOnly && (
        <div
          className={
            isDirty
              ? 'sticky bottom-2 z-20 px-3.5 py-2.5 rounded-2xl bg-[#FCFBF8]/95 backdrop-blur-sm border border-[#1E293B] shadow-md flex flex-col sm:flex-row sm:items-center justify-between gap-2'
              : 'flex justify-end'
          }
        >
          {isDirty && (
            <div className="flex items-center gap-2 text-xs font-semibold text-[#0F172A]">
              <AlertCircle className="w-4 h-4 text-amber-700 shrink-0" />
              <span>
                {t(
                  'You have unsaved brand or policy changes.',
                  'ব্র্যান্ড বা নীতিমালায় অসংরক্ষিত পরিবর্তন রয়েছে।'
                )}
              </span>
            </div>
          )}

          <div className="flex items-center gap-2 justify-end">
            {isDirty && (
              <button
                type="button"
                disabled={saving}
                onClick={handleDiscardChanges}
                className="min-h-[44px] px-4 py-2 rounded-xl bg-[#EFECE6] hover:bg-[#E2DFD7] text-[#334155] text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap disabled:opacity-50"
              >
                <Undo2 className="w-3.5 h-3.5" />
                <span>{t('Discard', 'বাতিল')}</span>
              </button>
            )}

            <button
              type="submit"
              disabled={saving || !isDirty || hasFormErrors}
              className="flex-1 sm:flex-initial min-h-[44px] px-5 py-2.5 bg-[#1E293B] hover:bg-[#0F172A] text-[#FCFBF8] rounded-xl text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 transition-colors whitespace-nowrap"
            >
              <Save className="w-4 h-4" />
              <span>
                {saving
                  ? t('Saving...', 'সংরক্ষণ হচ্ছে...')
                  : t('Save Brand & Policies', 'ব্র্যান্ড ও নীতিমালা সংরক্ষণ করুন')}
              </span>
            </button>
          </div>
        </div>
      )}
    </form>
  );
};
