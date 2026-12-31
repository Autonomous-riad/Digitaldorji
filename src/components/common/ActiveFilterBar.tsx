import React from 'react';
import { X } from 'lucide-react';

export interface ActiveFilterPill {
  key: string;
  label: string;
  colorHex?: string;
  variant?: 'default' | 'accent' | 'emerald';
  onRemove: () => void;
}

interface ActiveFilterBarProps {
  shownCount: number;
  totalCount: number;
  itemLabelEn: string;
  itemLabelBn: string;
  pills: ActiveFilterPill[];
  onResetAll: () => void;
  t: (en: string, bn: string) => string;
}

export const ActiveFilterBar: React.FC<ActiveFilterBarProps> = ({
  shownCount,
  totalCount,
  itemLabelEn,
  itemLabelBn,
  pills,
  onResetAll,
  t,
}) => {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 px-1 text-xs">
      <span className="text-purple-950/75 font-medium">
        {t('Showing', 'প্রদর্শিত')}{' '}
        <strong className="text-purple-950 font-bold">{shownCount}</strong>{' '}
        {t('of', 'টি / মোট')} {totalCount} {t(itemLabelEn, itemLabelBn)}
      </span>

      {pills.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 min-w-0 max-w-full">
          {pills.map((pill) => {
            const styleClass =
              pill.variant === 'accent'
                ? 'bg-purple-950/10 text-purple-950 border-purple-950/20 hover:bg-purple-950/20'
                : pill.variant === 'emerald'
                ? 'bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100'
                : 'bg-cream-200 text-purple-950 border-cream-300 hover:bg-cream-300';

            return (
              <button
                key={pill.key}
                type="button"
                onClick={pill.onRemove}
                title={pill.label}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full font-semibold border transition-colors cursor-pointer min-w-0 max-w-full ${styleClass}`}
              >
                {pill.colorHex && (
                  <span
                    className="w-2.5 h-2.5 rounded-full border border-purple-950/30 shrink-0"
                    style={{ backgroundColor: pill.colorHex }}
                  />
                )}
                <span className="truncate max-w-[190px] sm:max-w-[280px]">{pill.label}</span>
                <X className="w-3 h-3 shrink-0" />
              </button>
            );
          })}

          <button
            type="button"
            onClick={onResetAll}
            className="text-rose-700 hover:text-rose-900 font-bold flex items-center gap-1 hover:underline cursor-pointer pl-1"
          >
            <X className="w-3.5 h-3.5" />
            <span>{t('Reset All', 'সব রিসেট')}</span>
          </button>
        </div>
      )}
    </div>
  );
};
