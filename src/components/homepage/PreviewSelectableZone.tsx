import React from 'react';
import { StudioZoneId } from '../../data/defaultHomepageConfig';

interface PreviewSelectableZoneProps {
  zoneId: StudioZoneId;
  label: string;
  previewMode?: boolean;
  selectedZone?: StudioZoneId | null;
  onSelectZone?: (zoneId: StudioZoneId) => void;
  className?: string;
  children: React.ReactNode;
}

export const PreviewSelectableZone: React.FC<PreviewSelectableZoneProps> = ({
  zoneId,
  label,
  previewMode = false,
  selectedZone,
  onSelectZone,
  className = '',
  children,
}) => {
  if (!previewMode) {
    return <>{children}</>;
  }

  const isSelected = selectedZone === zoneId;

  const handleClickCapture = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    onSelectZone?.(zoneId);
  };

  return (
    <div
      role="button"
      tabIndex={0}
      onClickCapture={handleClickCapture}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          e.stopPropagation();
          onSelectZone?.(zoneId);
        }
      }}
      className={`group/zone relative cursor-pointer transition-all ${className}`}
      title={`Click to customize ${label}`}
    >
      {children}
      <div
        className={`pointer-events-none absolute inset-0 rounded-2xl transition-all z-30 ${
          isSelected
            ? 'ring-3 ring-indigo-600 ring-offset-2 ring-offset-transparent bg-indigo-500/[0.03]'
            : 'ring-0 group-hover/zone:ring-2 group-hover/zone:ring-indigo-400/80'
        }`}
      />
      <span
        className={`pointer-events-none absolute top-2 left-2 z-30 px-2 py-0.5 rounded-md text-[11px] font-bold shadow-sm transition-opacity ${
          isSelected
            ? 'opacity-100 bg-indigo-600 text-white'
            : 'opacity-0 group-hover/zone:opacity-100 bg-slate-900/90 text-white'
        }`}
      >
        {label}
      </span>
    </div>
  );
};
