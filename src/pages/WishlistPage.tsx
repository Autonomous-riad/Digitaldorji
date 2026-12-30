import React from 'react';
import { Heart, ShoppingBag, Trash2, ArrowRight, Sparkles } from 'lucide-react';
import { toast } from 'sonner';
import { useWishlist } from '../context/WishlistContext';
import { useTailor } from '../context/TailorContext';
import { useRouter } from '../context/RouterContext';
import { formatBDT } from '../utils/currency';

export const WishlistPage: React.FC = () => {
  const { items, removeFromWishlist, clearWishlist } = useWishlist();
  const { t, lang } = useTailor();
  const { navigate } = useRouter();

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10 space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-cream-300 pb-5">
        <div>
          <span className="text-xs font-bold uppercase tracking-wider text-purple-900/70">
            {t('Saved Collection', 'সংরক্ষিত কালেকশন')}
          </span>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-purple-950 font-serif-title mt-1 flex items-center gap-2.5">
            <Heart className="w-6 h-6 text-rose-600 fill-rose-600 shrink-0" />
            <span>{t('My Wishlist', 'আমার উইশলিস্ট')}</span>
          </h1>
          <p className="text-sm text-[#434C5E] mt-1">
            {t(
              'Save your favorite ready-made garments and accessories to revisit or order anytime.',
              'আপনার পছন্দের রেডিমেড পোশাক ও অ্যাক্সেসরিজ সংরক্ষণ করে রাখুন এবং যেকোনো সময় অর্ডার করুন।'
            )}
          </p>
        </div>

        {items.length > 0 && (
          <button
            type="button"
            onClick={() => {
              clearWishlist();
              toast.success(t('Wishlist cleared', 'উইশলিস্ট খালি করা হয়েছে'));
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-cream-300 bg-cream-50 hover:bg-rose-50 hover:border-rose-300 hover:text-rose-700 text-xs font-bold text-[#434C5E] transition-colors cursor-pointer self-start sm:self-auto"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>{t('Clear All', 'সব মুছুন')}</span>
          </button>
        )}
      </div>

      {items.length === 0 ? (
        <div className="bg-cream-50 rounded-2xl border border-cream-300 p-8 sm:p-12 text-center space-y-5 max-w-xl mx-auto">
          <div className="w-16 h-16 rounded-full bg-cream-200 border border-cream-300 flex items-center justify-center mx-auto text-purple-950/60">
            <Heart className="w-8 h-8" />
          </div>
          <div className="space-y-1.5">
            <h2 className="text-lg sm:text-xl font-bold text-purple-950 font-serif-title">
              {t('Your wishlist is empty', 'আপনার উইশলিস্ট খালি রয়েছে')}
            </h2>
            <p className="text-sm text-[#434C5E] max-w-md mx-auto leading-relaxed">
              {t(
                'Tap the heart icon on any ready-made outfit or accessory to keep it saved here for later.',
                'যেকোনো রেডিমেড পোশাক বা অ্যাক্সেসরিজের হার্ট আইকনে ট্যাপ করে এখানে সংরক্ষণ করতে পারবেন।'
              )}
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
            <button
              type="button"
              onClick={() => navigate('/ready-made')}
              className="px-5 py-2.5 rounded-xl bg-purple-950 hover:bg-purple-900 text-cream-50 text-sm font-bold inline-flex items-center gap-2 transition-colors cursor-pointer"
            >
              <ShoppingBag className="w-4 h-4" />
              <span>{t('Browse Ready-Made', 'রেডিমেড পোশাক দেখুন')}</span>
            </button>
            <button
              type="button"
              onClick={() => navigate('/accessories')}
              className="px-5 py-2.5 rounded-xl bg-cream-200 hover:bg-cream-300 border border-cream-300 text-purple-950 text-sm font-bold inline-flex items-center gap-2 transition-colors cursor-pointer"
            >
              <Sparkles className="w-4 h-4" />
              <span>{t('Explore Accessories', 'অ্যাক্সেসরিজ দেখুন')}</span>
            </button>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4 sm:gap-5">
          {items.map((item) => {
            const isAccessory = item.department === 'accessories';
            const detailPath = isAccessory ? `/accessories/${item.slug}` : `/ready-made/${item.slug}`;
            const fallbackImage = isAccessory
              ? '/images/accessories/wallet.jpg'
              : '/images/ready-made/panjabi-front.jpg';
            const isSale = item.sale_price !== null && item.sale_price < item.base_price;
            const displayPrice = item.sale_price ?? item.base_price;

            return (
              <div
                key={item.id}
                className="group bg-cream-50 rounded-2xl border border-cream-300 overflow-hidden hover:border-purple-950 hover:shadow-md transition-all flex flex-col"
              >
                <div
                  onClick={() => navigate(detailPath)}
                  className="relative aspect-[4/3] bg-cream-100 overflow-hidden cursor-pointer"
                >
                  <img
                    src={item.primary_image || fallbackImage}
                    alt={lang === 'bn' ? item.name_bn : item.name_en}
                    loading="lazy"
                    className="w-full h-full object-cover object-center group-hover:scale-105 transition-transform duration-300"
                    onError={(e) => {
                      const img = e.currentTarget;
                      if (!img.dataset.fallbackApplied) {
                        img.dataset.fallbackApplied = '1';
                        img.src = fallbackImage;
                      }
                    }}
                  />
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      removeFromWishlist(item.id);
                      toast.info(t('Removed from wishlist', 'উইশলিস্ট থেকে সরানো হয়েছে'));
                    }}
                    aria-label={t('Remove from wishlist', 'উইশলিস্ট থেকে সরান')}
                    title={t('Remove from wishlist', 'উইশলিস্ট থেকে সরান')}
                    className="absolute top-2.5 right-2.5 w-9 h-9 rounded-full bg-cream-50/95 hover:bg-rose-50 text-rose-600 border border-cream-300 shadow-xs flex items-center justify-center transition-colors cursor-pointer"
                  >
                    <Heart className="w-4 h-4 fill-rose-600" />
                  </button>
                </div>

                <div className="p-4 flex-1 flex flex-col justify-between gap-3">
                  <div className="space-y-1">
                    <p className="text-xs font-semibold text-[#434C5E] truncate">{item.category}</p>
                    <h2
                      onClick={() => navigate(detailPath)}
                      className="text-sm sm:text-base font-bold text-purple-950 font-serif-title line-clamp-2 cursor-pointer hover:underline"
                    >
                      {lang === 'bn' ? item.name_bn : item.name_en}
                    </h2>
                  </div>

                  <div className="pt-2.5 border-t border-cream-200 flex items-center justify-between gap-2">
                    <div className="flex items-baseline gap-1.5 tabular-nums">
                      <span className="text-base font-extrabold text-purple-950 font-mono">
                        {formatBDT(displayPrice, { useBanglaNumerals: lang === 'bn' })}
                      </span>
                      {isSale && (
                        <span className="text-xs text-[#656B60] line-through font-mono">
                          {formatBDT(item.base_price, { useBanglaNumerals: lang === 'bn' })}
                        </span>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() => navigate(detailPath)}
                      className="px-3 py-1.5 rounded-lg bg-purple-950 hover:bg-purple-900 text-cream-50 text-xs font-bold inline-flex items-center gap-1 transition-colors cursor-pointer shrink-0"
                    >
                      <span>{t('View Item', 'দেখুন')}</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
