import React from 'react';
import { ArrowLeft, Home, Scissors } from 'lucide-react';
import { useTailor } from '../context/TailorContext';
import { useRouter } from '../context/RouterContext';
import { tr } from '../i18n/translations';

export const NotFoundPage: React.FC = () => {
  const { lang, setActiveStep } = useTailor();
  const { currentPath, canGoBack, goBack } = useRouter();

  const handleGoHome = () => {
    setActiveStep('home');
  };

  const handleGoCatalog = () => {
    setActiveStep('catalog');
  };

  return (
    <section
      aria-labelledby="not-found-heading"
      className="min-h-[60vh] flex items-center justify-center py-10 sm:py-16"
    >
      <div className="w-full max-w-lg mx-auto rounded-2xl border border-[#DCE0E6] bg-[#FCFBF8] px-6 py-10 sm:px-10 sm:py-12 text-center shadow-xs">
        <div className="mx-auto mb-5 flex h-16 w-16 items-center justify-center rounded-2xl bg-[#F4F1EA] border border-[#DCE0E6] text-[#2C3A52]">
          <Scissors className="w-7 h-7" aria-hidden="true" />
        </div>

        <p className="text-xs font-bold uppercase tracking-[0.18em] text-[#5C6677] mb-2">
          {tr(lang, 'notFound.badge')}
        </p>

        <p
          aria-hidden="true"
          className="font-serif text-5xl sm:text-6xl font-bold tracking-tight text-[#2C3A52] leading-none mb-3 tabular-nums"
        >
          {tr(lang, 'notFound.code')}
        </p>

        <h1
          id="not-found-heading"
          className="font-serif text-2xl sm:text-3xl font-bold text-[#1E2530] mb-3"
        >
          {tr(lang, 'notFound.title')}
        </h1>

        <p className="text-sm sm:text-base text-[#434C5E] leading-relaxed mb-4">
          {tr(lang, 'notFound.description')}
        </p>

        {currentPath && currentPath !== '/' && (
          <p className="inline-block max-w-full truncate rounded-lg bg-[#F4F1EA] border border-[#DCE0E6] px-3 py-1 text-xs font-mono text-[#5C6677] mb-7">
            {currentPath}
          </p>
        )}

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-center gap-3">
          <button
            type="button"
            onClick={handleGoHome}
            className="inline-flex items-center justify-center gap-2 min-h-[46px] px-5 py-2.5 rounded-xl bg-[#2C3A52] hover:bg-[#1F2A3D] text-[#FCFBF8] text-sm font-bold transition-colors cursor-pointer shadow-xs"
          >
            <Home className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>{tr(lang, 'notFound.goHome')}</span>
          </button>

          <button
            type="button"
            onClick={handleGoCatalog}
            className="inline-flex items-center justify-center gap-2 min-h-[46px] px-5 py-2.5 rounded-xl bg-white hover:bg-[#F4F1EA] text-[#1E2530] border border-[#C5CBD4] text-sm font-bold transition-colors cursor-pointer"
          >
            <Scissors className="w-4 h-4 shrink-0 text-[#2C3A52]" aria-hidden="true" />
            <span>{tr(lang, 'notFound.tailoringCatalog')}</span>
          </button>
        </div>

        {canGoBack && (
          <div className="mt-5">
            <button
              type="button"
              onClick={() => goBack('/')}
              className="inline-flex items-center justify-center gap-1.5 min-h-[40px] px-3 py-1.5 text-xs font-semibold text-[#5C6677] hover:text-[#1E2530] transition-colors cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>{tr(lang, 'notFound.goBack')}</span>
            </button>
          </div>
        )}
      </div>
    </section>
  );
};
