import React from 'react';
import { useTailor } from '../context/TailorContext';
import { useRouter } from '../context/RouterContext';
import {
  HomepageCustomizationConfig,
  StudioZoneId,
} from '../data/defaultHomepageConfig';
import { resolveFontFamilyCss, resolveSurfaceStyle } from '../utils/surfaceStyles';
import { PreviewSelectableZone } from './homepage/PreviewSelectableZone';
import { resolveShopContact } from '../config/contactInfo';
import { Scissors, MapPin, Phone, Mail, Clock, MessageCircle } from 'lucide-react';

interface FooterProps {
  configOverride?: HomepageCustomizationConfig;
  previewMode?: boolean;
  selectedZone?: StudioZoneId | null;
  onSelectZone?: (zoneId: StudioZoneId) => void;
}

export const Footer: React.FC<FooterProps> = ({
  configOverride,
  previewMode = false,
  selectedZone,
  onSelectZone,
}) => {
  const { t, lang, homepageConfig, shopSettings } = useTailor();
  const { navigate } = useRouter();

  const hpConfig = configOverride || homepageConfig;
  const fCfg = hpConfig.footer;

  if (!fCfg.visible && !previewMode) {
    return null;
  }

  const contact = resolveShopContact(shopSettings, lang);
  const resolvedPhone = contact.phoneDisplay;
  const resolvedEmail = contact.email;
  const resolvedHours = t(contact.hoursEn, contact.hoursBn);

  const footerSurfaceStyle = resolveSurfaceStyle(fCfg.surfaceBackground, fCfg.bgColor);
  const textColor = fCfg.textColor || '#1E2530';
  const mutedColor = fCfg.mutedTextColor || textColor;
  const borderColor = fCfg.borderColor || '#DCE0E6';
  const headingFontStyle = { fontFamily: resolveFontFamilyCss(hpConfig.pageTheme.headingFont) };
  const bodyFontStyle = { fontFamily: resolveFontFamilyCss(hpConfig.pageTheme.bodyFont) };

  const paddingClass =
    fCfg.paddingSize === 'compact'
      ? 'pt-6 pb-32 lg:pb-5'
      : fCfg.paddingSize === 'spacious'
      ? 'pt-14 pb-36 lg:pb-12'
      : 'pt-10 pb-32 lg:pb-8';

  const footerElement = (
    <footer
      style={{
        ...footerSurfaceStyle,
        ...bodyFontStyle,
        color: textColor,
        borderColor,
        opacity: !fCfg.visible && previewMode ? 0.45 : 1,
      }}
      className={`border-t mt-auto ${paddingClass} shadow-2xs transition-colors`}
    >
      <div className={`${hpConfig.pageTheme.containerWidth || 'max-w-7xl'} mx-auto px-4 sm:px-6 lg:px-8 xl:px-10`}>
        <div
          style={{ color: textColor }}
          className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-8 lg:gap-10 xl:gap-12 text-sm"
        >
          {/* Col 1: Business Identity & Overview */}
          <div className="space-y-3 lg:space-y-3.5 lg:col-span-2">
            <button
              type="button"
              onClick={() => !previewMode && navigate('/')}
              className="flex items-center gap-2.5 lg:gap-3 text-left group cursor-pointer focus:outline-none"
            >
              {(shopSettings?.brandLogoUrl?.trim() || fCfg.logoImageUrl) ? (
                <img
                  src={shopSettings?.brandLogoUrl?.trim() || fCfg.logoImageUrl}
                  alt={fCfg.brandTitle || shopSettings?.shopName || 'Digital Dorji'}
                  style={{ borderColor }}
                  className="w-10 h-10 lg:w-11 lg:h-11 rounded-xl object-cover border shadow-xs"
                />
              ) : (
                <div
                  style={{ backgroundColor: fCfg.logoBgColor, borderColor }}
                  className="w-10 h-10 lg:w-11 lg:h-11 rounded-xl text-[#FCFBF8] border flex items-center justify-center shadow-xs transition-all"
                >
                  <Scissors className="w-5 h-5" />
                </div>
              )}
              <div>
                <span
                  style={{ ...headingFontStyle, color: textColor }}
                  className="text-lg lg:text-xl font-extrabold tracking-tight block leading-snug"
                >
                  {shopSettings?.shopName?.trim() || fCfg.brandTitle || 'Digital Dorji BD'}
                </span>
                <span style={{ color: mutedColor }} className="block text-xs lg:text-[14px] opacity-85 font-medium">
                  {t(fCfg.brandSubtitleEn, fCfg.brandSubtitleBn)}
                </span>
              </div>
            </button>

            <p style={{ color: mutedColor }} className="text-sm lg:text-[15px] leading-relaxed max-w-md lg:max-w-lg opacity-90">
              {t(fCfg.descriptionEn, fCfg.descriptionBn)}
            </p>

            {(() => {
              const sl = shopSettings?.socialLinks || {};
              const items = [
                { key: 'facebook', label: 'Facebook', url: sl.facebook },
                { key: 'instagram', label: 'Instagram', url: sl.instagram },
                { key: 'youtube', label: 'YouTube', url: sl.youtube },
                { key: 'tiktok', label: 'TikTok', url: sl.tiktok }
              ].filter((s) => typeof s.url === 'string' && /^https?:\/\//i.test(s.url.trim()));
              if (items.length === 0) return null;
              return (
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  {items.map((item) => (
                    <a
                      key={item.key}
                      href={item.url!.trim()}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={(e) => {
                        if (previewMode) e.preventDefault();
                      }}
                      style={{ borderColor, color: textColor }}
                      className="px-2.5 py-1 rounded-lg border text-xs font-semibold hover:opacity-80 transition-opacity"
                    >
                      {item.label}
                    </a>
                  ))}
                </div>
              );
            })()}
          </div>

          {/* Col 2: Legal & Consumer Rights */}
          {fCfg.showLegalCol && (
            <div className="space-y-3 lg:space-y-3.5">
              <h4
                style={{ ...headingFontStyle, color: textColor }}
                className="font-bold uppercase text-xs lg:text-[13.5px] tracking-wider"
              >
                {t(fCfg.legalTitleEn, fCfg.legalTitleBn)}
              </h4>
              <ul className="space-y-2 lg:space-y-2.5 text-sm lg:text-[15px]">
                <li>
                  <button
                    type="button"
                    onClick={() => !previewMode && navigate('/privacy-policy')}
                    style={{ color: mutedColor }}
                    className="opacity-85 hover:opacity-100 hover:underline transition-opacity cursor-pointer text-left"
                  >
                    {t('Privacy Policy', 'গোপনীয়তা নীতিমালা')}
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => !previewMode && navigate('/terms')}
                    style={{ color: mutedColor }}
                    className="opacity-85 hover:opacity-100 hover:underline transition-opacity cursor-pointer text-left"
                  >
                    {t('Terms of Service', 'সেবার শর্তাবলী')}
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => !previewMode && navigate('/refund-policy')}
                    style={{ color: mutedColor }}
                    className="opacity-85 hover:opacity-100 hover:underline transition-opacity cursor-pointer text-left"
                  >
                    {t('Refund & Alteration Policy', 'রিফান্ড ও অলটারেশন')}
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => !previewMode && navigate('/shipping-policy')}
                    style={{ color: mutedColor }}
                    className="opacity-85 hover:opacity-100 hover:underline transition-opacity cursor-pointer text-left"
                  >
                    {t('Shipping & Pickup Policy', 'শিপিং ও পিকআপ নীতি')}
                  </button>
                </li>
              </ul>
            </div>
          )}

          {/* Col 3: Company & Information */}
          {fCfg.showCompanyCol && (
            <div className="space-y-3 lg:space-y-3.5">
              <h4
                style={{ ...headingFontStyle, color: textColor }}
                className="font-bold uppercase text-xs lg:text-[13.5px] tracking-wider"
              >
                {t(fCfg.companyTitleEn, fCfg.companyTitleBn)}
              </h4>
              <ul className="space-y-2 lg:space-y-2.5 text-sm lg:text-[15px]">
                <li>
                  <button
                    type="button"
                    onClick={() => !previewMode && navigate('/about')}
                    style={{ color: mutedColor }}
                    className="opacity-85 hover:opacity-100 hover:underline transition-opacity cursor-pointer text-left"
                  >
                    {t('About Digital Dorji', 'আমাদের সম্পর্কে')}
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => !previewMode && navigate('/contact')}
                    style={{ color: mutedColor }}
                    className="opacity-85 hover:opacity-100 hover:underline transition-opacity cursor-pointer text-left"
                  >
                    {t('Contact & Support', 'যোগাযোগ ও সাপোর্ট')}
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => !previewMode && navigate('/faq')}
                    style={{ color: mutedColor }}
                    className="opacity-85 hover:opacity-100 hover:underline transition-opacity cursor-pointer text-left"
                  >
                    {t('FAQ & Help Center', 'সাধারণ জিজ্ঞাসা (FAQ)')}
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => !previewMode && navigate('/wishlist')}
                    style={{ color: mutedColor }}
                    className="opacity-85 hover:opacity-100 hover:underline transition-opacity cursor-pointer text-left"
                  >
                    {t('Saved Wishlist', 'উইশলিস্ট')}
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => !previewMode && navigate('/Autonomous')}
                    style={{ color: mutedColor }}
                    className="opacity-85 hover:opacity-100 hover:underline transition-opacity cursor-pointer text-left"
                  >
                    {t('Bangladesh', 'বাংলাদেশ')}
                  </button>
                </li>
              </ul>
            </div>
          )}

          {/* Col 4: Real Business Address & Hotline */}
          {fCfg.showHotlineCol && (
            <div className="space-y-3 lg:space-y-3.5">
              <h4
                style={{ ...headingFontStyle, color: textColor }}
                className="font-bold uppercase text-xs lg:text-[13.5px] tracking-wider"
              >
                {t(fCfg.hotlineTitleEn, fCfg.hotlineTitleBn)}
              </h4>
              <div style={{ color: mutedColor }} className="space-y-2 lg:space-y-2.5 text-sm lg:text-[15px]">
                {contact.addressEntries.map((entry) => (
                  <p key={entry.kind} className="flex items-start gap-2">
                    <MapPin className="w-3.5 h-3.5 lg:w-4 lg:h-4 shrink-0 mt-0.5 opacity-80" />
                    <span>
                      {contact.hasSeparateShowroom && (
                        <strong style={{ color: textColor }} className="font-semibold">
                          {t(`${entry.labelEn}: `, `${entry.labelBn}: `)}
                        </strong>
                      )}
                      {entry.value}
                    </span>
                  </p>
                ))}
                <p style={{ color: textColor }} className="flex items-center gap-2 font-bold font-mono tabular-nums">
                  <Phone className="w-3.5 h-3.5 shrink-0 opacity-85" />
                  {contact.phoneTelHref ? (
                    <a
                      href={contact.phoneTelHref}
                      onClick={(e) => {
                        if (previewMode) e.preventDefault();
                      }}
                      style={{ color: textColor }}
                      className="hover:underline"
                    >
                      {resolvedPhone}
                    </a>
                  ) : (
                    <span>{resolvedPhone}</span>
                  )}
                </p>
                <p className="flex items-center gap-2">
                  <Mail className="w-3.5 h-3.5 shrink-0 opacity-80" />
                  {contact.mailtoHref ? (
                    <a
                      href={contact.mailtoHref}
                      onClick={(e) => {
                        if (previewMode) e.preventDefault();
                      }}
                      style={{ color: textColor }}
                      className="hover:underline"
                    >
                      {resolvedEmail}
                    </a>
                  ) : (
                    <span>{resolvedEmail}</span>
                  )}
                </p>
                {contact.whatsappHref && (
                  <p className="flex items-center gap-2">
                    <MessageCircle className="w-3.5 h-3.5 shrink-0 opacity-85" />
                    <a
                      href={contact.whatsappHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={(e) => {
                        if (previewMode) e.preventDefault();
                      }}
                      style={{ color: textColor }}
                      className="hover:underline font-mono tabular-nums"
                    >
                      {t('WhatsApp:', 'হোয়াটসঅ্যাপ:')} {contact.whatsappDisplay}
                    </a>
                  </p>
                )}
                <p className="flex items-center gap-2 text-xs lg:text-[14px] opacity-85">
                  <Clock className="w-3.5 h-3.5 lg:w-4 lg:h-4 shrink-0 opacity-80" />
                  <span>{resolvedHours}</span>
                </p>
              </div>
            </div>
          )}
        </div>

        {/* Bottom Bar: Copyright */}
        <div
          style={{ borderColor, color: mutedColor }}
          className="pt-8 mt-8 border-t flex flex-col sm:flex-row items-center justify-between gap-4 text-xs lg:text-[14px] opacity-80"
        >
          <p>
            © {new Date().getFullYear()} {fCfg.brandTitle || 'Digital Dorji BD'}.{' '}
            {t(fCfg.copyrightEn, fCfg.copyrightBn)}
          </p>
        </div>
      </div>
    </footer>
  );

  return (
    <PreviewSelectableZone
      zoneId="footer"
      label="Site Footer"
      previewMode={previewMode}
      selectedZone={selectedZone}
      onSelectZone={onSelectZone}
    >
      {footerElement}
    </PreviewSelectableZone>
  );
};
