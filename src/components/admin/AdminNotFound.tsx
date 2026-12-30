import React, { useEffect } from 'react';
import { AlertTriangle, ArrowLeft, LayoutDashboard, ShoppingBag } from 'lucide-react';
import { useTailor } from '../../context/TailorContext';
import { useRouter } from '../../context/RouterContext';

export const AdminNotFound: React.FC = () => {
  const { t, lang } = useTailor();
  const { currentPath, navigate } = useRouter();

  useEffect(() => {
    const title =
      lang === 'bn'
        ? 'পেজটি পাওয়া যায়নি (৪০৪) — অ্যাডমিন | ডিজিটাল দর্জি'
        : 'Page Not Found (404) — Admin | Digital Dorji';
    document.title = title;
  }, [lang]);

  return (
    <div className="min-h-[60vh] flex items-center justify-center py-12 px-4">
      <div className="max-w-lg w-full bg-[#FCFBF8] border border-[#DCE0E6] rounded-2xl p-8 text-center shadow-xs space-y-5">
        <div className="w-14 h-14 mx-auto rounded-2xl bg-amber-50 border border-amber-200 flex items-center justify-center text-amber-700">
          <AlertTriangle className="w-7 h-7" />
        </div>

        <div className="space-y-2">
          <p className="text-xs font-mono font-bold uppercase tracking-wider text-amber-800">
            404 · {t('Admin Page Not Found', 'অ্যাডমিন পেজ পাওয়া যায়নি')}
          </p>
          <h1 className="text-xl sm:text-2xl font-bold text-[#0F172A]">
            {t("We couldn't find that admin page", 'এই অ্যাডমিন পেজটি খুঁজে পাওয়া যায়নি')}
          </h1>
          <p className="text-xs sm:text-sm text-[#475569] leading-relaxed">
            {t(
              'The URL you requested does not match any section of the Digital Dorji admin portal.',
              'আপনি যে লিংকটি খুলেছেন তা ডিজিটাল দর্জি অ্যাডমিন পোর্টালের কোনো সেকশনের সাথে মিলছে না।'
            )}
          </p>
          <p className="text-xs font-mono text-[#64748B] bg-[#EFECE6] border border-[#DCE0E6] rounded-lg px-3 py-1.5 inline-block max-w-full truncate">
            {currentPath}
          </p>
        </div>

        <div className="flex flex-wrap items-center justify-center gap-2.5 pt-2">
          <button
            type="button"
            onClick={() => navigate('/admin/dashboard')}
            className="min-h-[42px] px-4 py-2 rounded-xl bg-[#1E293B] hover:bg-[#0F172A] text-[#FCFBF8] text-xs sm:text-sm font-semibold inline-flex items-center gap-2 cursor-pointer transition-colors"
          >
            <LayoutDashboard className="w-4 h-4" />
            <span>{t('Back to Dashboard', 'ড্যাশবোর্ডে ফিরুন')}</span>
          </button>
          <button
            type="button"
            onClick={() => navigate('/admin/orders')}
            className="min-h-[42px] px-4 py-2 rounded-xl bg-[#EFECE6] hover:bg-[#DCE0E6] text-[#0F172A] border border-[#C5CBD4] text-xs sm:text-sm font-semibold inline-flex items-center gap-2 cursor-pointer transition-colors"
          >
            <ShoppingBag className="w-4 h-4" />
            <span>{t('View Orders', 'অর্ডার দেখুন')}</span>
          </button>
          <button
            type="button"
            onClick={() => window.history.back()}
            className="min-h-[42px] px-3.5 py-2 rounded-xl text-[#475569] hover:text-[#0F172A] hover:bg-[#EFECE6] text-xs sm:text-sm font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>{t('Go Back', 'পেছনে যান')}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
