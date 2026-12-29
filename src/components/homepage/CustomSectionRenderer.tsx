import React, { useEffect, useState } from 'react';
import {
  CardRadiusPreset,
  HomepageSectionEntry,
  NavTargetType,
} from '../../data/defaultHomepageConfig';
import { resolveCardRadiusClass, resolveSurfaceStyle } from '../../utils/surfaceStyles';
import { useTailor } from '../../context/TailorContext';
import { useRouter } from '../../context/RouterContext';
import { ArrowRight, ChevronDown, Quote, ShoppingBag } from 'lucide-react';

interface CustomSectionRendererProps {
  section: HomepageSectionEntry;
  cardRadius?: CardRadiusPreset;
  onNavigateTarget: (targetType: NavTargetType, customUrl?: string) => void;
  previewMode?: boolean;
}

interface FeaturedProductMini {
  id: string;
  slug?: string;
  name_en: string;
  name_bn?: string;
  category_name?: string;
  base_price: number;
  discount_price?: number | null;
  primary_image?: string;
  image_url?: string;
}

export const CustomSectionRenderer: React.FC<CustomSectionRendererProps> = ({
  section,
  cardRadius = 'lg',
  onNavigateTarget,
  previewMode = false,
}) => {
  const { t } = useTailor();
  const { navigate } = useRouter();
  const block = section.customBlock;
  const [products, setProducts] = useState<FeaturedProductMini[]>([]);
  const [productsLoading, setProductsLoading] = useState(false);
  const [openFaqId, setOpenFaqId] = useState<string | null>(null);

  useEffect(() => {
    if (block?.variant !== 'featured_products') return;
    let active = true;
    setProductsLoading(true);
    fetch('/api/ready-made/products')
      .then((res) => (res.ok ? res.json() : null))
      .then((json) => {
        if (!active || !json?.success || !Array.isArray(json.data)) return;
        let list: FeaturedProductMini[] = json.data;
        if (block.productCategory && block.productCategory.trim()) {
          const catFilter = block.productCategory.toLowerCase().trim();
          const filtered = list.filter(
            (p) =>
              (p.category_name || '').toLowerCase().includes(catFilter) ||
              (p.name_en || '').toLowerCase().includes(catFilter)
          );
          if (filtered.length > 0) list = filtered;
        }
        setProducts(list.slice(0, block.productLimit || 3));
      })
      .catch(() => {})
      .finally(() => {
        if (active) setProductsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [block?.variant, block?.productCategory, block?.productLimit]);

  if (!block) return null;

  const radiusClass = resolveCardRadiusClass(cardRadius);
  const surfaceStyle = resolveSurfaceStyle(block.surfaceBackground, block.bgColor);
  const textColor = block.textColor || '#0F172A';
  const mutedColor = block.mutedTextColor || textColor;
  const borderColor = block.borderColor || '#C5CBD4';

  const paddingClass =
    block.paddingSize === 'compact'
      ? 'p-4 sm:p-5'
      : block.paddingSize === 'spacious'
      ? 'p-6 sm:p-10 lg:p-12'
      : 'p-5 sm:p-8';

  const headingSizeClass =
    block.headingSize === 'sm'
      ? 'text-lg sm:text-xl lg:text-2xl'
      : block.headingSize === 'lg'
      ? 'text-2xl sm:text-3xl lg:text-4xl'
      : 'text-xl sm:text-2xl lg:text-3xl';

  const alignClass =
    block.textAlign === 'left'
      ? 'text-left items-start'
      : block.textAlign === 'right'
      ? 'text-right items-end'
      : 'text-center items-center';

  const imgHeightClass =
    block.imageHeight === 'sm'
      ? 'h-44'
      : block.imageHeight === 'lg'
      ? 'h-96'
      : 'h-64';

  if (block.variant === 'announcement_bar') {
    return (
      <section
        style={{
          ...surfaceStyle,
          color: textColor,
          borderColor,
        }}
        className={`${radiusClass} border px-4 py-3 sm:px-6 sm:py-3.5 lg:px-7 lg:py-4 shadow-xs flex flex-col sm:flex-row items-center justify-between gap-3`}
      >
        <div className="flex flex-wrap items-center gap-2.5 lg:gap-3">
          {(block.badgeEn || block.badgeBn) && (
            <span className="text-xs lg:text-[13.5px] font-bold uppercase tracking-wider opacity-85">
              {t(block.badgeEn || '', block.badgeBn || '')}
            </span>
          )}
          {(block.badgeEn || block.badgeBn) && (
            <span aria-hidden="true" className="opacity-50">
              ·
            </span>
          )}
          <p className="text-sm lg:text-base font-bold">
            {t(block.headingEn, block.headingBn)}
          </p>
        </div>
        {(block.buttonLabelEn || block.buttonLabelBn) && (
          <button
            type="button"
            onClick={() =>
              !previewMode &&
              onNavigateTarget(block.buttonTargetType || 'tailoring', block.buttonCustomUrl)
            }
            style={{
              backgroundColor: block.buttonBgColor || '#FCFBF8',
              color: block.buttonTextColor || '#0F172A',
            }}
            className="px-4 py-2 lg:px-5 lg:py-2.5 rounded-lg text-sm lg:text-[15px] font-bold flex items-center gap-1.5 shrink-0 cursor-pointer shadow-2xs whitespace-nowrap"
          >
            <span>{t(block.buttonLabelEn || '', block.buttonLabelBn || '')}</span>
            <ArrowRight className="w-3.5 h-3.5 lg:w-4 lg:h-4" />
          </button>
        )}
      </section>
    );
  }

  if (block.variant === 'split_promo') {
    const mediaFirst = block.mediaPosition !== 'right';
    const mediaCol = (
      <div className="lg:col-span-6">
        {block.imageUrl ? (
          <div className={`w-full ${imgHeightClass} lg:h-full min-h-[260px] rounded-xl overflow-hidden border`} style={{ borderColor }}>
            <img
              src={block.imageUrl}
              alt={t(block.headingEn, block.headingBn)}
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
          </div>
        ) : (
          <div
            style={{ borderColor }}
            className="w-full h-64 lg:h-full min-h-[260px] rounded-xl border border-dashed flex flex-col items-center justify-center p-6 text-center opacity-75"
          >
            <ShoppingBag className="w-8 h-8 mb-2 opacity-60" />
            <p className="text-xs font-semibold">Add a promotional or atelier photo in the Inspector</p>
          </div>
        )}
      </div>
    );

    const copyCol = (
      <div className={`lg:col-span-6 flex flex-col justify-center space-y-4 ${alignClass}`}>
        {(block.badgeEn || block.badgeBn) && (
          <span style={{ color: mutedColor }} className="text-xs lg:text-[13.5px] font-bold uppercase tracking-wider opacity-85">
            {t(block.badgeEn || '', block.badgeBn || '')}
          </span>
        )}
        <h2 className={`${headingSizeClass} font-extrabold font-serif-title [text-wrap:balance]`}>
          {t(block.headingEn, block.headingBn)}
        </h2>
        {(block.bodyEn || block.bodyBn) && (
          <p style={{ color: mutedColor }} className="text-sm sm:text-base lg:text-[16px] leading-relaxed opacity-95">
            {t(block.bodyEn || '', block.bodyBn || '')}
          </p>
        )}
        {(block.buttonLabelEn || block.buttonLabelBn) && (
          <div className="pt-1">
            <button
              type="button"
              onClick={() =>
                !previewMode &&
                onNavigateTarget(block.buttonTargetType || 'tailoring', block.buttonCustomUrl)
              }
              style={{
                backgroundColor: block.buttonBgColor || '#2C3A52',
                color: block.buttonTextColor || '#FCFBF8',
              }}
              className="px-5 py-3 lg:px-6 lg:py-3 rounded-xl text-sm lg:text-[15px] font-bold inline-flex items-center gap-2 cursor-pointer shadow-xs whitespace-nowrap"
            >
              <span>{t(block.buttonLabelEn || '', block.buttonLabelBn || '')}</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        )}
      </div>
    );

    return (
      <section
        style={{ ...surfaceStyle, color: textColor, borderColor }}
        className={`${radiusClass} border ${paddingClass} shadow-xs overflow-hidden`}
      >
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 sm:gap-8 items-stretch">
          {mediaFirst ? (
            <>
              {mediaCol}
              {copyCol}
            </>
          ) : (
            <>
              {copyCol}
              {mediaCol}
            </>
          )}
        </div>
      </section>
    );
  }

  if (block.variant === 'featured_products') {
    return (
      <section
        style={{ ...surfaceStyle, color: textColor, borderColor }}
        className={`${radiusClass} border ${paddingClass} shadow-xs space-y-6`}
      >
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 border-b pb-4" style={{ borderColor }}>
          <div className="space-y-1">
            {(block.badgeEn || block.badgeBn) && (
              <span style={{ color: mutedColor }} className="text-xs font-bold uppercase tracking-wider block opacity-85">
                {t(block.badgeEn || '', block.badgeBn || '')}
              </span>
            )}
            <h2 className={`${headingSizeClass} font-extrabold font-serif-title`}>
              {t(block.headingEn, block.headingBn)}
            </h2>
            {(block.bodyEn || block.bodyBn) && (
              <p style={{ color: mutedColor }} className="text-sm opacity-90">
                {t(block.bodyEn || '', block.bodyBn || '')}
              </p>
            )}
          </div>
          {(block.buttonLabelEn || block.buttonLabelBn) && (
            <button
              type="button"
              onClick={() =>
                !previewMode &&
                onNavigateTarget(block.buttonTargetType || 'clothes', block.buttonCustomUrl)
              }
              style={{
                backgroundColor: block.buttonBgColor || '#2C3A52',
                color: block.buttonTextColor || '#FCFBF8',
              }}
              className="px-4 py-2.5 rounded-xl text-sm font-bold inline-flex items-center gap-2 shrink-0 cursor-pointer whitespace-nowrap"
            >
              <span>{t(block.buttonLabelEn || '', block.buttonLabelBn || '')}</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          )}
        </div>

        {productsLoading ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {[1, 2, 3].map((i) => (
              <div key={i} className="h-64 rounded-xl bg-black/5 animate-pulse" />
            ))}
          </div>
        ) : products.length === 0 ? (
          <div className="py-8 text-center text-xs opacity-75">
            {t('Ready-made showcase items will appear here once published in the catalog.', 'রেডিমেড পণ্য ক্যাটালগ থেকে এখানে প্রদর্শিত হবে।')}
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {products.map((prod) => {
              const img = prod.primary_image || prod.image_url;
              const effectivePrice =
                prod.discount_price && prod.discount_price < prod.base_price
                  ? prod.discount_price
                  : prod.base_price;
              return (
                <button
                  key={prod.id}
                  type="button"
                  onClick={() => {
                    if (previewMode) return;
                    if (prod.slug) navigate(`/ready-made/${prod.slug}`);
                    else navigate('/ready-made');
                  }}
                  style={{ borderColor }}
                  className="group text-left rounded-xl border bg-black/[0.02] hover:-translate-y-0.5 transition-all overflow-hidden flex flex-col cursor-pointer"
                >
                  <div className="w-full aspect-[4/3] bg-black/5 overflow-hidden">
                    {img ? (
                      <img
                        src={img}
                        alt={t(prod.name_en, prod.name_bn || prod.name_en)}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-200"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center opacity-50">
                        <ShoppingBag className="w-8 h-8" />
                      </div>
                    )}
                  </div>
                  <div className="p-4 lg:p-5 space-y-1.5 lg:space-y-2 flex-1 flex flex-col justify-between">
                    <div>
                      {prod.category_name && (
                        <span style={{ color: mutedColor }} className="text-xs lg:text-[13.5px] font-semibold uppercase tracking-wide opacity-80 block">
                          {prod.category_name}
                        </span>
                      )}
                      <h3 className="text-sm lg:text-[17px] font-bold leading-snug">
                        {t(prod.name_en, prod.name_bn || prod.name_en)}
                      </h3>
                    </div>
                    <div className="flex items-baseline gap-2 pt-1 font-mono tabular-nums">
                      <span className="text-sm lg:text-[17px] font-extrabold">
                        ৳{Number(effectivePrice || 0).toLocaleString()}
                      </span>
                      {prod.discount_price && prod.discount_price < prod.base_price && (
                        <span className="text-xs lg:text-[14px] line-through opacity-60">
                          ৳{Number(prod.base_price).toLocaleString()}
                        </span>
                      )}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </section>
    );
  }

  if (block.variant === 'trust_highlights') {
    const items = block.items || [];
    return (
      <section
        style={{ ...surfaceStyle, color: textColor, borderColor }}
        className={`${radiusClass} border ${paddingClass} shadow-xs space-y-5`}
      >
        <div className={`flex flex-col ${alignClass} space-y-1`}>
          {(block.badgeEn || block.badgeBn) && (
            <span style={{ color: mutedColor }} className="text-xs font-bold uppercase tracking-wider opacity-85">
              {t(block.badgeEn || '', block.badgeBn || '')}
            </span>
          )}
          <h2 className={`${headingSizeClass} font-extrabold font-serif-title`}>
            {t(block.headingEn, block.headingBn)}
          </h2>
        </div>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 lg:gap-5">
          {items.map((item) => (
            <div
              key={item.id}
              style={{ borderColor }}
              className="rounded-xl border p-4 lg:p-5 space-y-1 lg:space-y-1.5 bg-black/[0.02]"
            >
              <div className="text-xl sm:text-2xl lg:text-3xl font-extrabold font-mono tabular-nums">
                {item.value}
              </div>
              <div className="text-sm lg:text-base font-bold">
                {t(item.labelEn, item.labelBn)}
              </div>
              {(item.detailEn || item.detailBn) && (
                <p style={{ color: mutedColor }} className="text-xs lg:text-[14px] lg:leading-relaxed opacity-85">
                  {t(item.detailEn || '', item.detailBn || '')}
                </p>
              )}
            </div>
          ))}
        </div>
      </section>
    );
  }

  if (block.variant === 'testimonials') {
    const testimonials = (block.testimonials || []).filter(
      (item) => Boolean(item?.name?.trim() && (item?.quoteEn?.trim() || item?.quoteBn?.trim()))
    );
    if (testimonials.length === 0) {
      if (!previewMode) return null;
      return (
        <section
          style={{ ...surfaceStyle, color: textColor, borderColor }}
          className={`${radiusClass} border border-dashed ${paddingClass} text-center text-xs font-medium opacity-80`}
        >
          {t(
            'Testimonials block is hidden on the storefront until real customer reviews are added.',
            'আসল গ্রাহকের মতামত যোগ না করা পর্যন্ত এই সেকশনটি ওয়েবসাইটে লুকানো থাকবে।'
          )}
        </section>
      );
    }
    return (
      <section
        style={{ ...surfaceStyle, color: textColor, borderColor }}
        className={`${radiusClass} border ${paddingClass} shadow-xs space-y-5 lg:space-y-6`}
      >
        <div className={`flex flex-col ${alignClass} space-y-1.5`}>
          {(block.badgeEn || block.badgeBn) && (
            <span style={{ color: mutedColor }} className="text-xs lg:text-[13.5px] font-bold uppercase tracking-wider opacity-85">
              {t(block.badgeEn || '', block.badgeBn || '')}
            </span>
          )}
          <h2 className={`${headingSizeClass} font-extrabold font-serif-title`}>
            {t(block.headingEn, block.headingBn)}
          </h2>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-5 lg:gap-6">
          {testimonials.map((item) => (
            <div
              key={item.id}
              style={{ borderColor }}
              className="rounded-xl border p-5 lg:p-6 space-y-3 lg:space-y-4 flex flex-col justify-between bg-black/[0.02]"
            >
              <div className="space-y-2.5">
                <Quote className="w-5 h-5 opacity-45" />
                <p className="text-sm lg:text-[15.5px] leading-relaxed font-normal">
                  “{t(item.quoteEn, item.quoteBn)}”
                </p>
              </div>
              <div className="pt-3 border-t" style={{ borderColor }}>
                <p className="text-sm lg:text-[15.5px] font-bold">{item.name}</p>
                <p style={{ color: mutedColor }} className="text-xs lg:text-[14px] opacity-80">
                  {t(item.roleEn, item.roleBn)}
                </p>
              </div>
            </div>
          ))}
        </div>
      </section>
    );
  }

  if (block.variant === 'faq_accordion') {
    const faqs = block.faqs || [];
    return (
      <section
        style={{ ...surfaceStyle, color: textColor, borderColor }}
        className={`${radiusClass} border ${paddingClass} shadow-xs space-y-5 lg:space-y-6`}
      >
        <div className={`flex flex-col ${alignClass} space-y-1`}>
          {(block.badgeEn || block.badgeBn) && (
            <span style={{ color: mutedColor }} className="text-xs lg:text-[13.5px] font-bold uppercase tracking-wider opacity-85">
              {t(block.badgeEn || '', block.badgeBn || '')}
            </span>
          )}
          <h2 className={`${headingSizeClass} font-extrabold font-serif-title`}>
            {t(block.headingEn, block.headingBn)}
          </h2>
          {(block.bodyEn || block.bodyBn) && (
            <p style={{ color: mutedColor }} className="text-sm lg:text-base opacity-90 max-w-2xl">
              {t(block.bodyEn || '', block.bodyBn || '')}
            </p>
          )}
        </div>
        <div className="divide-y rounded-xl border overflow-hidden" style={{ borderColor }}>
          {faqs.map((faq) => {
            const isOpen = openFaqId === faq.id;
            return (
              <div key={faq.id} style={{ borderColor }}>
                <button
                  type="button"
                  onClick={() => setOpenFaqId(isOpen ? null : faq.id)}
                  className="w-full px-4 py-3.5 lg:px-6 lg:py-4 text-left flex items-center justify-between gap-3 font-bold text-sm lg:text-base cursor-pointer hover:bg-black/[0.02]"
                >
                  <span>{t(faq.questionEn, faq.questionBn)}</span>
                  <ChevronDown
                    className={`w-4 h-4 lg:w-5 lg:h-5 shrink-0 transition-transform duration-150 ${
                      isOpen ? 'rotate-180' : ''
                    }`}
                  />
                </button>
                {isOpen && (
                  <div
                    style={{ color: mutedColor }}
                    className="px-4 pb-4 lg:px-6 lg:pb-5 text-sm lg:text-[15.5px] leading-relaxed opacity-90"
                  >
                    {t(faq.answerEn, faq.answerBn)}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>
    );
  }

  // Default: image_banner or text_card
  return (
    <section
      style={{
        ...surfaceStyle,
        color: textColor,
        borderColor,
      }}
      className={`${radiusClass} border ${paddingClass} shadow-xs space-y-4 overflow-hidden`}
    >
      {block.imageUrl && (
        <div className={`w-full ${imgHeightClass} rounded-xl overflow-hidden border border-black/10`}>
          <img
            src={block.imageUrl}
            alt={t(block.headingEn, block.headingBn)}
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover"
          />
        </div>
      )}

      <div className={`flex flex-col ${alignClass} space-y-2.5 lg:space-y-3.5`}>
        {(block.badgeEn || block.badgeBn) && (
          <span style={{ color: mutedColor }} className="text-xs lg:text-[13.5px] font-bold uppercase tracking-wider opacity-85">
            {t(block.badgeEn || '', block.badgeBn || '')}
          </span>
        )}
        <h2 className={`${headingSizeClass} font-extrabold font-serif-title [text-wrap:balance]`}>
          {t(block.headingEn, block.headingBn)}
        </h2>
        {(block.bodyEn || block.bodyBn) && (
          <p style={{ color: mutedColor }} className="text-sm lg:text-base font-normal max-w-3xl leading-relaxed opacity-90">
            {t(block.bodyEn || '', block.bodyBn || '')}
          </p>
        )}
        {(block.buttonLabelEn || block.buttonLabelBn) && (
          <div className="pt-2">
            <button
              type="button"
              onClick={() =>
                !previewMode &&
                onNavigateTarget(block.buttonTargetType || 'tailoring', block.buttonCustomUrl)
              }
              style={{
                backgroundColor: block.buttonBgColor || '#2C3A52',
                color: block.buttonTextColor || '#FCFBF8',
              }}
              className="px-5 py-2.5 lg:px-6 lg:py-3 rounded-xl text-sm lg:text-[15px] font-bold flex items-center gap-2 cursor-pointer shadow-xs whitespace-nowrap"
            >
              <span>{t(block.buttonLabelEn || '', block.buttonLabelBn || '')}</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        )}
      </div>
    </section>
  );
};
