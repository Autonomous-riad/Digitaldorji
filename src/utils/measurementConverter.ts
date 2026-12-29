/**
 * Measurement Conversion and Validation Utilities
 * Handles Inch (DB Standard) <-> Centimeter (Metric Display) conversions,
 * strict numeric bounds validation, bilingual error messages, and snapshot generation.
 */

import type { GarmentItem, MeasurementMethod, MeasurementSchemaField } from '../types/tailor';
import { toBengaliNumerals } from './currency';
import { syncMeasurementPromptsToFields } from './measurementPromptSync';

export const INCH_TO_CM_RATIO = 2.54;

const BENGALI_TO_ASCII_DIGITS: Record<string, string> = {
  '০': '0',
  '১': '1',
  '২': '2',
  '৩': '3',
  '৪': '4',
  '৫': '5',
  '৬': '6',
  '৭': '7',
  '৮': '8',
  '৯': '9',
};

/**
 * Normalizes Bengali digits (০-৯) to ASCII digits (0-9) and trims whitespace.
 */
export function normalizeMeasurementDigits(raw: string): string {
  return String(raw ?? '')
    .trim()
    .replace(/[০-৯]/g, (d) => BENGALI_TO_ASCII_DIGITS[d] ?? d);
}

/**
 * Strictly parses a raw user-typed measurement string without silently coercing invalid text.
 * Rejects letters, mixed strings ("15abc"), scientific notation ("1e3"), and lone signs/dots.
 */
export function parseMeasurementInput(raw: string): {
  isEmpty: boolean;
  isValidNumber: boolean;
  value: number | null;
} {
  const normalized = normalizeMeasurementDigits(raw);
  if (normalized === '') {
    return { isEmpty: true, isValidNumber: false, value: null };
  }

  // Allow optional leading +/- sign and standard decimal formats (e.g. "17", "17.5", ".5", "-5", "0")
  if (!/^[+-]?(\d+(\.\d+)?|\.\d+)$/.test(normalized)) {
    return { isEmpty: false, isValidNumber: false, value: null };
  }

  const parsed = Number(normalized);
  if (!Number.isFinite(parsed)) {
    return { isEmpty: false, isValidNumber: false, value: null };
  }

  return { isEmpty: false, isValidNumber: true, value: parsed };
}

/**
 * Converts value from inches to centimeters
 */
export function inchToCm(inch: number, precision: number = 1): number {
  if (isNaN(inch)) return 0;
  const cm = inch * INCH_TO_CM_RATIO;
  return Number(cm.toFixed(precision));
}

/**
 * Converts value from centimeters to inches
 */
export function cmToInch(cm: number, precision: number = 2): number {
  if (isNaN(cm)) return 0;
  const inch = cm / INCH_TO_CM_RATIO;
  return Number(inch.toFixed(precision));
}

/**
 * Formats a measurement number for display with unit label
 */
export function formatMeasurement(
  valInInch: number,
  displayUnit: 'inch' | 'cm',
  showUnitSuffix: boolean = true
): string {
  if (isNaN(valInInch)) return '0';

  if (displayUnit === 'cm') {
    const cmVal = inchToCm(valInInch, 1);
    return showUnitSuffix ? `${cmVal} cm` : `${cmVal}`;
  }

  const rounded = Number(valInInch.toFixed(2));
  return showUnitSuffix ? `${rounded}"` : `${rounded}`;
}

export const formatMeasurementWithUnit = formatMeasurement;

/**
 * Converts all measurement values in an object from base inches to the target display unit
 */
export function getDisplayMeasurements(
  measurementsInInch: Record<string, number>,
  targetUnit: 'inch' | 'cm'
): Record<string, number> {
  if (targetUnit === 'inch') {
    return { ...measurementsInInch };
  }

  const converted: Record<string, number> = {};
  for (const [k, v] of Object.entries(measurementsInInch)) {
    converted[k] = inchToCm(v, 1);
  }
  return converted;
}

/**
 * Converts user display input back to base inches for storage
 */
export function inputToInch(
  inputValue: number,
  currentUnit: 'inch' | 'cm'
): number {
  if (currentUnit === 'inch') {
    return Number(inputValue.toFixed(2));
  }
  return cmToInch(inputValue, 2);
}

/**
 * Resolves the canonical measurement schema fields for a garment across
 * MeasurementForm, CheckoutReview, and TailorContext.
 */
export function resolveGarmentMeasurementFields(
  garment: GarmentItem | null | undefined
): MeasurementSchemaField[] {
  if (!garment) return [];
  const anyGarment = garment as GarmentItem & { measurementSchema?: unknown };
  if (Array.isArray(garment.measurement_schema?.fields)) {
    return garment.measurement_schema.fields;
  }
  if (Array.isArray(anyGarment.measurementSchema)) {
    return syncMeasurementPromptsToFields(
      anyGarment.measurementSchema as string[],
      garment.measurementFields
    ).measurement_schema.fields;
  }
  return (garment.measurementFields || []).map((f) => ({
    key: f.key || f.id,
    label_en: f.nameEn,
    label_bn: f.nameBn,
    required: f.required !== false,
    min: f.minInch,
    max: f.maxInch,
    default: f.defaultInch,
    diagram:
      f.diagram ||
      (f.id.includes('shoulder')
        ? 'shoulder'
        : f.id.includes('chest') || f.id.includes('bust')
        ? 'chest'
        : f.id.includes('waist')
        ? 'waist'
        : f.id.includes('sleeve')
        ? 'sleeve'
        : f.id.includes('neck')
        ? 'neck'
        : f.id.includes('length')
        ? 'length'
        : 'shoulder'),
    image: f.image,
    step: f.step,
    hint_en: f.hintEn || f.description,
    hint_bn: f.hintBn,
  }));
}

/**
 * Looks up the stored measurement value in inches for a field (with legacy key aliases).
 * Returns undefined when missing — NEVER silently substitutes default or min values.
 */
export function getStoredMeasurementInch(
  measurements: Record<string, number> | null | undefined,
  field: Pick<MeasurementFieldDef, 'key'>
): number | undefined {
  if (!measurements) return undefined;
  const direct = measurements[field.key];
  if (direct !== undefined && direct !== null) return direct;
  if ((field.key === 'shirt_length' || field.key === 'kameez_length') && measurements['length'] !== undefined) {
    return measurements['length'];
  }
  if (field.key === 'length' && measurements['shirt_length'] !== undefined) {
    return measurements['shirt_length'];
  }
  if (field.key === 'length' && measurements['kameez_length'] !== undefined) {
    return measurements['kameez_length'];
  }
  return undefined;
}

export interface MeasurementValidationResult {
  isValid: boolean;
  errors: Record<string, string>;
}

export interface MeasurementFieldDef {
  key: string;
  label_en: string;
  label_bn: string;
  required?: boolean;
  min: number; // in inches
  max: number; // in inches
  default?: number;
}

export interface FieldValidationOutcome {
  valid: boolean;
  reason?: 'required' | 'invalid_number' | 'out_of_range';
  errorEn?: string;
  errorBn?: string;
}

function getBoundsLabels(field: MeasurementFieldDef, displayUnit: 'inch' | 'cm') {
  const minNum = displayUnit === 'cm' ? inchToCm(field.min, 1) : field.min;
  const maxNum = displayUnit === 'cm' ? inchToCm(field.max, 1) : field.max;
  const minEn = String(minNum);
  const maxEn = String(maxNum);
  const minBn = toBengaliNumerals(minEn);
  const maxBn = toBengaliNumerals(maxEn);
  const unitEn = displayUnit === 'cm' ? 'cm' : 'inches';
  const unitBn = displayUnit === 'cm' ? 'সেমি' : 'ইঞ্চি';
  return { minNum, maxNum, minEn, maxEn, minBn, maxBn, unitEn, unitBn };
}

function buildRequiredError(field: MeasurementFieldDef, displayUnit: 'inch' | 'cm'): FieldValidationOutcome {
  const { minEn, maxEn, minBn, maxBn, unitEn, unitBn } = getBoundsLabels(field, displayUnit);
  return {
    valid: false,
    reason: 'required',
    errorEn: `${field.label_en} is required (must be between ${minEn} and ${maxEn} ${unitEn})`,
    errorBn: `${field.label_bn} দেওয়া আবশ্যক (${minBn} থেকে ${maxBn} ${unitBn}র মধ্যে)`,
  };
}

function buildInvalidNumberError(field: MeasurementFieldDef, displayUnit: 'inch' | 'cm'): FieldValidationOutcome {
  const { minEn, maxEn, minBn, maxBn, unitEn, unitBn } = getBoundsLabels(field, displayUnit);
  return {
    valid: false,
    reason: 'invalid_number',
    errorEn: `${field.label_en} must be a valid number between ${minEn} and ${maxEn} ${unitEn}`,
    errorBn: `${field.label_bn}-এর জন্য সঠিক সংখ্যা লিখুন (${minBn} থেকে ${maxBn} ${unitBn}র মধ্যে)`,
  };
}

function buildRangeError(field: MeasurementFieldDef, displayUnit: 'inch' | 'cm'): FieldValidationOutcome {
  const { minEn, maxEn, minBn, maxBn, unitEn, unitBn } = getBoundsLabels(field, displayUnit);
  return {
    valid: false,
    reason: 'out_of_range',
    errorEn: `${field.label_en} must be between ${minEn} and ${maxEn} ${unitEn}`,
    errorBn: `${field.label_bn} ${minBn} থেকে ${maxBn} ${unitBn}র মধ্যে হতে হবে`,
  };
}

/**
 * Validates a raw user-typed string in the currently active display unit ('inch' or 'cm').
 * Never clamps or modifies user input.
 */
export function validateMeasurementRawInput(
  rawText: string | undefined,
  field: MeasurementFieldDef,
  displayUnit: 'inch' | 'cm' = 'inch'
): FieldValidationOutcome {
  const isRequired = field.required !== false;
  const parsed = parseMeasurementInput(rawText ?? '');

  if (parsed.isEmpty) {
    if (isRequired) {
      return buildRequiredError(field, displayUnit);
    }
    return { valid: true };
  }

  if (!parsed.isValidNumber || parsed.value === null) {
    return buildInvalidNumberError(field, displayUnit);
  }

  const { minNum, maxNum } = getBoundsLabels(field, displayUnit);
  if (parsed.value <= 0 || parsed.value < minNum || parsed.value > maxNum) {
    return buildRangeError(field, displayUnit);
  }

  return { valid: true };
}

/**
 * Validates a single stored measurement value (in inches) against field min/max bounds.
 */
export function validateMeasurementValue(
  valInInch: number | undefined | null,
  field: MeasurementFieldDef,
  displayUnit: 'inch' | 'cm' = 'inch'
): FieldValidationOutcome {
  const isRequired = field.required !== false;

  if (valInInch === undefined || valInInch === null) {
    if (isRequired) {
      return buildRequiredError(field, displayUnit);
    }
    return { valid: true };
  }

  if (typeof valInInch !== 'number' || !Number.isFinite(valInInch)) {
    return buildInvalidNumberError(field, displayUnit);
  }

  if (valInInch <= 0 || valInInch < field.min || valInInch > field.max) {
    return buildRangeError(field, displayUnit);
  }

  return { valid: true };
}

/**
 * Validates a measurement object against a garment's schema (measurements stored in inches)
 */
export function validateMeasurements(
  measurementsInInch: Record<string, number>,
  fields: MeasurementFieldDef[],
  lang: 'en' | 'bn' = 'en',
  displayUnit: 'inch' | 'cm' = 'inch'
): MeasurementValidationResult {
  const errors: Record<string, string> = {};
  let isValid = true;

  for (const f of fields) {
    const val = getStoredMeasurementInch(measurementsInInch, f);
    const res = validateMeasurementValue(val, f, displayUnit);
    if (!res.valid) {
      errors[f.key] = lang === 'bn' ? (res.errorBn || '') : (res.errorEn || '');
      isValid = false;
    }
  }

  return { isValid, errors };
}

export interface GarmentMeasurementsValidationSummary {
  valid: boolean;
  errors: Record<string, FieldValidationOutcome>;
  invalidFields: Array<{
    field: MeasurementSchemaField;
    errorEn: string;
    errorBn: string;
    reason: FieldValidationOutcome['reason'];
  }>;
  firstInvalidKey: string | null;
}

/**
 * Authoritative end-to-end measurement validator shared by Step 2 (/order/fit),
 * Step 4 Review (/order/review), step-bar navigation, and order submission.
 */
export function validateGarmentMeasurements(params: {
  garment: GarmentItem | null | undefined;
  measurementMethod: MeasurementMethod;
  measurements: Record<string, number>;
  rawInputs?: Record<string, string>;
  displayUnit?: 'inch' | 'cm';
}): GarmentMeasurementsValidationSummary {
  const { garment, measurementMethod, measurements, rawInputs, displayUnit = 'inch' } = params;

  if (!garment) {
    return { valid: false, errors: {}, invalidFields: [], firstInvalidKey: null };
  }

  // Reference sample garment & doorstep master tailor measurement do not require manual numeric inputs
  if (measurementMethod !== 'custom_manual' && measurementMethod !== 'preset_size') {
    return { valid: true, errors: {}, invalidFields: [], firstInvalidKey: null };
  }

  const fields = resolveGarmentMeasurementFields(garment);
  const errors: Record<string, FieldValidationOutcome> = {};
  const invalidFields: GarmentMeasurementsValidationSummary['invalidFields'] = [];

  for (const field of fields) {
    let result: FieldValidationOutcome;
    if (rawInputs && Object.prototype.hasOwnProperty.call(rawInputs, field.key)) {
      result = validateMeasurementRawInput(rawInputs[field.key], field, displayUnit);
    } else {
      const storedVal = getStoredMeasurementInch(measurements, field);
      result = validateMeasurementValue(storedVal, field, displayUnit);
    }

    if (!result.valid) {
      errors[field.key] = result;
      invalidFields.push({
        field,
        errorEn: result.errorEn || `${field.label_en} is invalid`,
        errorBn: result.errorBn || `${field.label_bn} সঠিক নয়`,
        reason: result.reason,
      });
    }
  }

  return {
    valid: invalidFields.length === 0,
    errors,
    invalidFields,
    firstInvalidKey: invalidFields[0]?.field.key ?? null,
  };
}

/**
 * Creates an immutable snapshot JSON object of measurements for order items
 */
export function createMeasurementsSnapshot(params: {
  garmentId: string;
  garmentNameEn: string;
  garmentNameBn: string;
  measurementsInInch: Record<string, number>;
  fields: MeasurementFieldDef[];
  method: string;
  unit?: 'inch' | 'cm';
  fitSilhouette?: 'slim' | 'regular' | 'comfort';
  specialNotes?: string;
}) {
  const fieldsSnapshot = params.fields.map((f) => {
    const stored = getStoredMeasurementInch(params.measurementsInInch, f);
    const inchVal = stored !== undefined && Number.isFinite(stored) ? stored : 0;
    return {
      key: f.key,
      label_en: f.label_en,
      label_bn: f.label_bn,
      value_inch: inchVal,
      value_cm: inchToCm(inchVal, 1),
      min_inch: f.min,
      max_inch: f.max,
      required: f.required !== false,
    };
  });

  return {
    schema_version: '1.0',
    garment_id: params.garmentId,
    garment_name_en: params.garmentNameEn,
    garment_name_bn: params.garmentNameBn,
    method: params.method,
    base_storage_unit: 'inch',
    selected_view_unit: params.unit || 'inch',
    fit_silhouette: params.fitSilhouette || 'regular',
    special_notes: params.specialNotes || '',
    fields: fieldsSnapshot,
    raw_inch_values: { ...params.measurementsInInch },
    created_at: new Date().toISOString(),
  };
}
