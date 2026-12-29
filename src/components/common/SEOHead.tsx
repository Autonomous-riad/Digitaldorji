import React, { useEffect } from 'react';
import { SupportedLang, tr } from '../../i18n/translations';

interface SEOHeadProps {
  title?: string;
  description?: string;
  lang?: SupportedLang;
  canonicalUrl?: string;
  ogImage?: string;
  structuredData?: object;
  noIndex?: boolean;
}

export const SEOHead: React.FC<SEOHeadProps> = ({
  title,
  description,
  lang = 'en',
  canonicalUrl,
  ogImage = '/images/garments/panjabi-kurta.jpg',
  structuredData,
  noIndex = false,
}) => {
  const effectiveTitle = title || tr(lang, 'seo.homeTitle');
  const effectiveDescription = description || tr(lang, 'seo.homeDesc');

  useEffect(() => {
    // Sync document language & title
    if (typeof document !== 'undefined') {
      document.documentElement.lang = lang;
      document.title = effectiveTitle;
    }

    const siteOrigin = typeof window !== 'undefined' 
      ? ((import.meta as any).env?.VITE_SITE_URL || window.location.origin) 
      : '';
    
    const effectiveCanonicalUrl = canonicalUrl || (typeof window !== 'undefined' 
      ? `${siteOrigin}${window.location.pathname}` 
      : '/');

    const effectiveOgImage = ogImage.startsWith('http') 
      ? ogImage 
      : `${siteOrigin}${ogImage.startsWith('/') ? '' : '/'}${ogImage}`;

    // Update Meta Description
    let metaDesc = document.querySelector('meta[name="description"]');
    if (!metaDesc) {
      metaDesc = document.createElement('meta');
      metaDesc.setAttribute('name', 'description');
      document.head.appendChild(metaDesc);
    }
    metaDesc.setAttribute('content', effectiveDescription);

    // Update Robots Meta (noindex for 404 pages, index for normal pages)
    let metaRobots = document.querySelector('meta[name="robots"]');
    if (noIndex) {
      if (!metaRobots) {
        metaRobots = document.createElement('meta');
        metaRobots.setAttribute('name', 'robots');
        document.head.appendChild(metaRobots);
      }
      metaRobots.setAttribute('content', 'noindex, nofollow');
    } else if (metaRobots) {
      metaRobots.setAttribute('content', 'index, follow');
    }

    // Update OpenGraph Title
    let ogTitle = document.querySelector('meta[property="og:title"]');
    if (ogTitle) ogTitle.setAttribute('content', effectiveTitle);

    // Update OpenGraph Description
    let ogDesc = document.querySelector('meta[property="og:description"]');
    if (ogDesc) ogDesc.setAttribute('content', effectiveDescription);

    // Update OpenGraph Image
    let ogImg = document.querySelector('meta[property="og:image"]');
    if (ogImg) ogImg.setAttribute('content', effectiveOgImage);

    // Update OpenGraph URL
    let ogUrl = document.querySelector('meta[property="og:url"]');
    if (ogUrl) ogUrl.setAttribute('content', effectiveCanonicalUrl);

    // Update or Insert Canonical Link
    let linkCanonical = document.querySelector('link[rel="canonical"]');
    if (!linkCanonical) {
      linkCanonical = document.createElement('link');
      linkCanonical.setAttribute('rel', 'canonical');
      document.head.appendChild(linkCanonical);
    }
    linkCanonical.setAttribute('href', effectiveCanonicalUrl);

    // If dynamic structured data is provided, insert or update JSON-LD tag
    if (structuredData) {
      const scriptId = 'dynamic-page-jsonld';
      let script = document.getElementById(scriptId);
      if (!script) {
        script = document.createElement('script');
        script.id = scriptId;
        script.setAttribute('type', 'application/ld+json');
        document.head.appendChild(script);
      }
      script.textContent = JSON.stringify(structuredData);
    }
  }, [effectiveTitle, effectiveDescription, lang, canonicalUrl, ogImage, structuredData, noIndex]);

  return null;
};
