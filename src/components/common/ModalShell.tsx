import React, { useEffect } from 'react';
import { X } from 'lucide-react';
import { ViewportPortal } from './ViewportPortal';

export interface ModalShellProps {
  onClose: () => void;
  title?: React.ReactNode;
  subtitle?: React.ReactNode;
  icon?: React.ReactNode;
  maxWidthClass?: string;
  zIndexClass?: string;
  backdropClassName?: string;
  panelClassName?: string;
  headerClassName?: string;
  bodyClassName?: string;
  footerClassName?: string;
  footer?: React.ReactNode;
  onSubmit?: React.FormEventHandler<HTMLFormElement>;
  noValidate?: boolean;
  closeOnBackdrop?: boolean;
  hideCloseButton?: boolean;
  closeButtonClassName?: string;
  children: React.ReactNode;
}

export const ModalShell: React.FC<ModalShellProps> = ({
  onClose,
  title,
  subtitle,
  icon,
  maxWidthClass = 'max-w-lg',
  zIndexClass = 'z-50',
  backdropClassName = 'bg-slate-950/60 backdrop-blur-xs',
  panelClassName = 'bg-white border-slate-200',
  headerClassName = 'border-slate-100 bg-white',
  bodyClassName = 'p-5 sm:p-6',
  footerClassName = 'border-slate-100 bg-slate-50/80',
  footer,
  onSubmit,
  noValidate = false,
  closeOnBackdrop = true,
  hideCloseButton = false,
  closeButtonClassName = 'text-slate-400 hover:text-slate-700 hover:bg-slate-100',
  children,
}) => {
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  const showHeader = Boolean(title || subtitle || icon);

  const content = (
    <>
      <div className={`flex-1 min-h-0 overflow-y-auto ${bodyClassName}`}>
        {children}
      </div>
      {footer && (
        <div className={`shrink-0 px-5 py-3.5 border-t ${footerClassName}`}>
          {footer}
        </div>
      )}
    </>
  );

  return (
    <ViewportPortal>
      <div
        className={`fixed inset-0 ${zIndexClass} flex items-center justify-center p-3 sm:p-4 overscroll-contain animate-fadeIn ${backdropClassName}`}
        onClick={(e) => {
          if (closeOnBackdrop && e.target === e.currentTarget) {
            onClose();
          }
        }}
        role="dialog"
        aria-modal="true"
      >
        <div
          className={`relative w-full ${maxWidthClass} max-h-[90dvh] flex flex-col overflow-hidden rounded-2xl shadow-2xl border animate-modalPop ${panelClassName}`}
        >
        {showHeader && (
          <div className={`shrink-0 flex items-start justify-between gap-3 px-5 py-4 border-b ${headerClassName}`}>
            <div className="flex items-start gap-3 min-w-0">
              {icon && <div className="shrink-0 mt-0.5">{icon}</div>}
              <div className="min-w-0">
                {title && (
                  <h3 className="text-base sm:text-lg font-bold leading-snug break-words">
                    {title}
                  </h3>
                )}
                {subtitle && (
                  <p className="text-xs opacity-75 mt-0.5 leading-relaxed">
                    {subtitle}
                  </p>
                )}
              </div>
            </div>
            {!hideCloseButton && (
              <button
                type="button"
                onClick={onClose}
                aria-label="Close modal"
                className={`shrink-0 p-1.5 rounded-lg transition-colors cursor-pointer ${closeButtonClassName}`}
              >
                <X className="w-5 h-5" />
              </button>
            )}
          </div>
        )}

        {onSubmit ? (
          <form onSubmit={onSubmit} noValidate={noValidate} className="flex flex-col flex-1 min-h-0">
            {content}
          </form>
        ) : (
          content
        )}
      </div>
      </div>
    </ViewportPortal>
  );
};
