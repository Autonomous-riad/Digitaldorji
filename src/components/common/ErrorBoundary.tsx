import React from 'react';
import { AlertTriangle, RotateCcw, ArrowLeft, RefreshCw } from 'lucide-react';
import { getSavedLanguage } from '../../i18n/translations';
import { reportClientError } from '../../services/api';

interface ErrorBoundaryProps {
  children: React.ReactNode;
  surface?: string;
  fallbackTitle?: string;
  fallbackMessage?: string;
  resetKey?: string | number;
  compact?: boolean;
  onBack?: () => void;
}

interface ErrorBoundaryState {
  hasError: boolean;
}

export class ErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  componentDidUpdate(prevProps: ErrorBoundaryProps) {
    if (this.state.hasError && prevProps.resetKey !== this.props.resetKey) {
      this.setState({ hasError: false });
    }
  }

  componentDidCatch(error: Error) {
    const page = typeof window !== 'undefined' ? window.location.pathname : '/';
    const safeMsg = error instanceof Error ? `${error.name}: ${error.message}` : String(error || 'Unknown error');
    reportClientError({
      surface: this.props.surface || 'app',
      page,
      error: safeMsg.slice(0, 300),
    });
  }

  private handleReload = () => {
    if (typeof window !== 'undefined') {
      window.location.reload();
    }
  };

  private handleBack = () => {
    if (this.props.onBack) {
      this.setState({ hasError: false });
      this.props.onBack();
      return;
    }
    if (typeof window !== 'undefined' && window.history.length > 1) {
      this.setState({ hasError: false });
      window.history.back();
    } else if (typeof window !== 'undefined') {
      window.location.href = '/';
    }
  };

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    const isBn = getSavedLanguage() === 'bn';
    const title =
      this.props.fallbackTitle ||
      (isBn ? 'কিছু একটা সমস্যা হয়েছে' : 'Something went wrong');
    const message =
      this.props.fallbackMessage ||
      (isBn
        ? 'এই অংশটি দেখানো যায়নি। অনুগ্রহ করে রিলোড করুন অথবা আগের পেজে ফিরে যান।'
        : 'This section could not be displayed right now. Please reload or go back.');

    if (this.props.compact) {
      return (
        <div
          role="alert"
          className="rounded-2xl border border-amber-200 bg-amber-50/80 p-4 text-xs text-amber-950 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
        >
          <div className="flex items-start gap-2.5 min-w-0">
            <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
            <div className="min-w-0">
              <p className="font-bold break-words">{title}</p>
              <p className="text-[11px] text-amber-900 mt-0.5 break-words">{message}</p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => this.setState({ hasError: false })}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-white border border-amber-300 text-amber-900 font-semibold text-xs hover:bg-amber-100 cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" />
              <span>{isBn ? 'আবার চেষ্টা' : 'Retry'}</span>
            </button>
          </div>
        </div>
      );
    }

    return (
      <div
        role="alert"
        className="w-full max-w-lg mx-auto my-8 px-4"
      >
        <div className="rounded-2xl border border-amber-200 bg-[#FFFDF7] p-6 sm:p-7 text-center space-y-4 shadow-xs">
          <div className="w-11 h-11 rounded-full bg-amber-100 text-amber-700 flex items-center justify-center mx-auto">
            <AlertTriangle className="w-5 h-5" />
          </div>
          <div className="space-y-1.5">
            <h2 className="text-base sm:text-lg font-bold text-[#0F172A] break-words">
              {title}
            </h2>
            <p className="text-xs sm:text-sm text-[#475569] leading-relaxed break-words">
              {message}
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
            <button
              type="button"
              onClick={() => this.setState({ hasError: false })}
              className="min-h-[42px] inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#1E293B] hover:bg-[#0F172A] text-white text-xs font-bold cursor-pointer transition-colors"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>{isBn ? 'আবার চেষ্টা করুন' : 'Try Again'}</span>
            </button>
            <button
              type="button"
              onClick={this.handleReload}
              className="min-h-[42px] inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-white border border-[#CBD5E1] hover:bg-[#F6F4EF] text-[#0F172A] text-xs font-bold cursor-pointer transition-colors"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>{isBn ? 'রিলোড করুন' : 'Reload'}</span>
            </button>
            <button
              type="button"
              onClick={this.handleBack}
              className="min-h-[42px] inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-white border border-[#CBD5E1] hover:bg-[#F6F4EF] text-[#334155] text-xs font-semibold cursor-pointer transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>{isBn ? 'পিছনে যান' : 'Go Back'}</span>
            </button>
          </div>
        </div>
      </div>
    );
  }
}
