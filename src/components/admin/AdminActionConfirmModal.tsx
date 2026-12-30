import React, { useEffect, useState } from 'react';
import { ModalShell } from '../common/ModalShell';
import { useTailor } from '../../context/TailorContext';
import { AlertTriangle, ShieldCheck, RotateCcw } from 'lucide-react';

export interface AdminActionConfirmModalProps {
  open: boolean;
  title: string;
  description?: string;
  orderNumber?: string;
  highlightLabel?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: 'primary' | 'danger' | 'warning';
  requireReason?: boolean;
  showOptionalReason?: boolean;
  reasonLabel?: string;
  reasonPlaceholder?: string;
  minReasonLength?: number;
  loading?: boolean;
  onConfirm: (reason?: string) => void | Promise<void>;
  onCancel: () => void;
}

export const AdminActionConfirmModal: React.FC<AdminActionConfirmModalProps> = ({
  open,
  title,
  description,
  orderNumber,
  highlightLabel,
  confirmLabel,
  cancelLabel,
  tone = 'primary',
  requireReason = false,
  showOptionalReason = false,
  reasonLabel,
  reasonPlaceholder,
  minReasonLength = 3,
  loading = false,
  onConfirm,
  onCancel,
}) => {
  const { t } = useTailor();
  const [reason, setReason] = useState('');
  const [validationError, setValidationError] = useState('');

  useEffect(() => {
    if (open) {
      setReason('');
      setValidationError('');
    }
  }, [open, title, orderNumber, highlightLabel]);

  if (!open) return null;

  const showReasonInput = requireReason || showOptionalReason;
  const trimmedReason = reason.trim();
  const reasonInvalid = requireReason && trimmedReason.length < minReasonLength;

  const handleConfirmClick = () => {
    if (loading) return;
    if (reasonInvalid) {
      setValidationError(
        t(
          `Please provide a reason (at least ${minReasonLength} characters).`,
          `অনুগ্রহ করে কমপক্ষে ${minReasonLength} অক্ষরের একটি কারণ লিখুন।`
        )
      );
      return;
    }
    setValidationError('');
    onConfirm(showReasonInput ? trimmedReason || undefined : undefined);
  };

  const bannerClasses =
    tone === 'danger'
      ? 'bg-rose-50 border-rose-200 text-rose-950'
      : tone === 'warning'
      ? 'bg-amber-50 border-amber-200 text-amber-950'
      : 'bg-[#F6F4EF] border-[#DCE0E6] text-[#0F172A]';

  const confirmBtnClasses =
    tone === 'danger'
      ? 'bg-rose-700 hover:bg-rose-800 text-white'
      : tone === 'warning'
      ? 'bg-amber-700 hover:bg-amber-800 text-white'
      : 'bg-[#1E293B] hover:bg-[#0F172A] text-[#FCFBF8]';

  const IconComp =
    tone === 'danger' ? AlertTriangle : tone === 'warning' ? RotateCcw : ShieldCheck;

  const iconToneClass =
    tone === 'danger'
      ? 'text-rose-700'
      : tone === 'warning'
      ? 'text-amber-700'
      : 'text-[#1E293B]';

  return (
    <ModalShell
      onClose={() => {
        if (!loading) onCancel();
      }}
      maxWidthClass="max-w-md"
      zIndexClass="z-[75]"
      panelClassName="bg-[#FCFBF8] border-[#DCE0E6] text-[#0F172A]"
      headerClassName="bg-[#FCFBF8] border-[#DCE0E6]"
      footerClassName="bg-[#F6F4EF] border-[#DCE0E6]"
      title={title}
      subtitle={orderNumber ? `${t('Order', 'অর্ডার')}: ${orderNumber}` : undefined}
      bodyClassName="p-5 space-y-4 text-xs"
      footer={
        <div className="flex items-center justify-end gap-2 text-xs">
          <button
            type="button"
            disabled={loading}
            onClick={onCancel}
            className="min-h-[42px] px-4 py-2 rounded-xl border border-[#C5CBD4] bg-[#FCFBF8] hover:bg-[#EFECE6] text-[#0F172A] font-semibold cursor-pointer disabled:opacity-50 transition-colors"
          >
            {cancelLabel || t('Cancel', 'বাতিল')}
          </button>
          <button
            type="button"
            disabled={loading || reasonInvalid}
            onClick={handleConfirmClick}
            className={`min-h-[42px] px-4 py-2 rounded-xl font-bold cursor-pointer disabled:opacity-50 transition-colors ${confirmBtnClasses}`}
          >
            {loading
              ? t('Processing...', 'প্রক্রিয়াকরণ হচ্ছে...')
              : confirmLabel || t('Confirm', 'নিশ্চিত করুন')}
          </button>
        </div>
      }
    >
      <div className={`p-3.5 rounded-xl border flex items-start gap-2.5 ${bannerClasses}`}>
        <IconComp className={`w-4 h-4 shrink-0 mt-0.5 ${iconToneClass}`} />
        <div className="min-w-0 space-y-1.5 flex-1">
          {orderNumber && (
            <div className="font-mono font-bold text-xs tracking-tight">{orderNumber}</div>
          )}
          {highlightLabel && (
            <div className="text-sm font-bold leading-snug break-words">{highlightLabel}</div>
          )}
          {description && (
            <p className="text-xs leading-relaxed opacity-90">{description}</p>
          )}
        </div>
      </div>

      {showReasonInput && (
        <div className="space-y-1.5">
          <label className="block font-semibold text-[#334155]">
            {reasonLabel ||
              (requireReason
                ? t('Reason (Required)', 'কারণ (আবশ্যক)')
                : t('Reason / Note (Optional)', 'কারণ / নোট (ঐচ্ছিক)'))}
          </label>
          <textarea
            rows={2}
            value={reason}
            disabled={loading}
            onChange={(e) => {
              setReason(e.target.value);
              if (validationError) setValidationError('');
            }}
            placeholder={
              reasonPlaceholder ||
              t('Enter brief reason for audit log...', 'অডিট লগের জন্য সংক্ষিপ্ত কারণ লিখুন...')
            }
            className="w-full p-2.5 rounded-xl bg-[#F6F4EF] border border-[#C5CBD4] text-xs text-[#0F172A] focus:outline-none focus:bg-[#FCFBF8] focus:border-[#1E293B]"
          />
          {validationError && (
            <p className="text-[11px] font-semibold text-rose-700">{validationError}</p>
          )}
        </div>
      )}
    </ModalShell>
  );
};
