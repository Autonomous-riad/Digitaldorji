import React, { useEffect, useRef, useState } from 'react';

export interface NumericInputProps
  extends Omit<
    React.InputHTMLAttributes<HTMLInputElement>,
    'type' | 'value' | 'onChange' | 'onBlur' | 'onFocus'
  > {
  value: number | '' | null | undefined;
  onValueChange: (val: number) => void;
  min?: number;
  max?: number;
  allowNegative?: boolean;
  /** Value emitted on blur (and optionally on empty edit) when left blank. Defaults to 0. */
  fallbackOnBlur?: number;
  /**
   * Value emitted to parent immediately when the user clears the field while typing.
   * Pass `undefined` to keep parent state untouched until blur (useful for ranged measurement fields).
   * Defaults to `fallbackOnBlur ?? 0`.
   */
  commitEmptyAs?: number | undefined;
  onFocus?: React.FocusEventHandler<HTMLInputElement>;
  onBlur?: React.FocusEventHandler<HTMLInputElement>;
}

function clampValue(num: number, min?: number, max?: number, allowNegative?: boolean): number {
  let next = num;
  const effectiveMin = min !== undefined ? min : allowNegative ? undefined : 0;
  if (effectiveMin !== undefined && next < effectiveMin) {
    next = effectiveMin;
  }
  if (max !== undefined && next > max) {
    next = max;
  }
  return next;
}

export const NumericInput: React.FC<NumericInputProps> = ({
  value,
  onValueChange,
  min,
  max,
  allowNegative = false,
  fallbackOnBlur = 0,
  commitEmptyAs = fallbackOnBlur,
  onFocus,
  onBlur,
  onKeyDown,
  ...rest
}) => {
  const formatPropValue = (v: number | '' | null | undefined): string => {
    if (v === '' || v === null || v === undefined) return '';
    return Number.isFinite(Number(v)) ? String(v) : '';
  };

  const [draft, setDraft] = useState<string>(() => formatPropValue(value));
  const isFocusedRef = useRef(false);

  useEffect(() => {
    if (!isFocusedRef.current) {
      setDraft(formatPropValue(value));
    }
  }, [value]);

  const blocksNegative = !allowNegative && (min === undefined || min >= 0);

  const handleKeyDown: React.KeyboardEventHandler<HTMLInputElement> = (e) => {
    if (blocksNegative && e.key === '-') {
      e.preventDefault();
    }
    onKeyDown?.(e);
  };

  const handleFocus: React.FocusEventHandler<HTMLInputElement> = (e) => {
    isFocusedRef.current = true;
    onFocus?.(e);
  };

  const handleChange: React.ChangeEventHandler<HTMLInputElement> = (e) => {
    const raw = e.target.value;
    setDraft(raw);

    const trimmed = raw.trim();
    if (trimmed === '' || trimmed === '-' || trimmed === '.' || trimmed === '-.') {
      if (trimmed === '' && commitEmptyAs !== undefined) {
        onValueChange(clampValue(commitEmptyAs, min, max, allowNegative));
      }
      return;
    }

    const parsed = Number(trimmed);
    if (!Number.isFinite(parsed)) return;

    // While typing, enforce non-negative floor immediately if negative is disallowed;
    // defer positive min/max clamping until blur so multi-digit typing (e.g. "4" -> "42") works naturally.
    const nextVal = blocksNegative ? Math.max(0, parsed) : parsed;
    onValueChange(nextVal);
  };

  const handleBlur: React.FocusEventHandler<HTMLInputElement> = (e) => {
    isFocusedRef.current = false;
    const trimmed = draft.trim();
    let finalVal: number;

    if (trimmed === '' || !Number.isFinite(Number(trimmed))) {
      finalVal = blocksNegative ? Math.max(0, fallbackOnBlur) : fallbackOnBlur;
    } else {
      finalVal = clampValue(Number(trimmed), min, max, allowNegative);
    }

    setDraft(String(finalVal));
    onValueChange(finalVal);
    onBlur?.(e);
  };

  return (
    <input
      {...rest}
      type="number"
      min={blocksNegative ? Math.max(0, min ?? 0) : min}
      max={max}
      value={draft}
      onKeyDown={handleKeyDown}
      onFocus={handleFocus}
      onChange={handleChange}
      onBlur={handleBlur}
    />
  );
};
