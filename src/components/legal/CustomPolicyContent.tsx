import React from 'react';
import { useTailor } from '../../context/TailorContext';

type PolicyPageKey = 'about' | 'shipping' | 'refund' | 'privacy' | 'terms';

export const usePolicyOverride = (pageKey: PolicyPageKey) => {
  const { lang, shopSettings } = useTailor();
  const override = shopSettings?.policyPages?.[pageKey];
  const isBn = lang === 'bn';

  const customTitle = isBn
    ? override?.titleBn?.trim() || override?.titleEn?.trim() || ''
    : override?.titleEn?.trim() || override?.titleBn?.trim() || '';

  const customBody = isBn
    ? override?.bodyBn?.trim() || override?.bodyEn?.trim() || ''
    : override?.bodyEn?.trim() || override?.bodyBn?.trim() || '';

  const paragraphs = customBody
    ? customBody
        .split(/\n{2,}/)
        .map((p) => p.trim())
        .filter(Boolean)
    : [];

  return {
    hasCustomBody: paragraphs.length > 0,
    customTitle,
    paragraphs
  };
};

export const CustomPolicyBody: React.FC<{ paragraphs: string[] }> = ({ paragraphs }) => {
  return (
    <div className="prose prose-purple max-w-none text-sm lg:text-base text-purple-950/85 space-y-4 lg:space-y-5 leading-relaxed">
      {paragraphs.map((para, idx) => (
        <p key={idx} className="whitespace-pre-line">
          {para}
        </p>
      ))}
    </div>
  );
};
