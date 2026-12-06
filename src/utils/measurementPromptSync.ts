import type { MeasurementField, MeasurementSchema, MeasurementSchemaField } from '../types/tailor';

interface KnownMeasurementSpec {
  key: string;
  aliases: string[];
  defaultEn: string;
  defaultBn: string;
  min: number;
  max: number;
  defaultInch: number;
  diagram: string;
  category: 'upper' | 'lower' | 'full';
  hintEn: string;
  hintBn: string;
}

const KNOWN_SPECS: KnownMeasurementSpec[] = [
  {
    key: 'chest',
    aliases: ['chest', 'bust', 'chest around', 'বুক', 'বুকে'],
    defaultEn: 'Chest',
    defaultBn: 'বুকে',
    min: 20,
    max: 65,
    defaultInch: 38,
    diagram: 'chest',
    category: 'upper',
    hintEn: 'Measure around the fullest part of the chest/bust.',
    hintBn: 'বুকের সবচেয়ে প্রশস্ত অংশ ঘুরিয়ে মাপ নিন।'
  },
  {
    key: 'waist',
    aliases: ['waist', 'কোমর'],
    defaultEn: 'Waist',
    defaultBn: 'কোমর',
    min: 18,
    max: 60,
    defaultInch: 32,
    diagram: 'waist',
    category: 'lower',
    hintEn: 'Measure around your natural waistline.',
    hintBn: 'কোমরের স্বাভাবিক অংশ ঘুরিয়ে মাপ নিন।'
  },
  {
    key: 'hip',
    aliases: ['hip', 'hips', 'হিপ'],
    defaultEn: 'Hip',
    defaultBn: 'হিপ',
    min: 20,
    max: 65,
    defaultInch: 38,
    diagram: 'waist',
    category: 'lower',
    hintEn: 'Measure around the widest part of the hips.',
    hintBn: 'হিপের সবচেয়ে প্রশস্ত অংশ ঘুরিয়ে মাপ নিন।'
  },
  {
    key: 'shoulder',
    aliases: ['shoulder', 'কাঁধ'],
    defaultEn: 'Shoulder',
    defaultBn: 'কাঁধ',
    min: 10,
    max: 26,
    defaultInch: 17,
    diagram: 'shoulder',
    category: 'upper',
    hintEn: 'Measure across the back from shoulder bone to shoulder bone.',
    hintBn: 'এক কাঁধের হাড় থেকে অন্য কাঁধের হাড় পর্যন্ত মাপ দিন।'
  },
  {
    key: 'sleeve',
    aliases: ['sleeve', 'sleeve length', 'হাতা'],
    defaultEn: 'Sleeve',
    defaultBn: 'হাতা',
    min: 4,
    max: 36,
    defaultInch: 24,
    diagram: 'sleeve',
    category: 'upper',
    hintEn: 'Measure from the shoulder seam down to the wrist.',
    hintBn: 'কাঁধের সেলাই থেকে কবজি পর্যন্ত হাতার মাপ নিন।'
  },
  {
    key: 'collar',
    aliases: ['collar', 'neck', 'কলার', 'গলা'],
    defaultEn: 'Collar / Neck',
    defaultBn: 'কলার',
    min: 10,
    max: 24,
    defaultInch: 15,
    diagram: 'neck',
    category: 'upper',
    hintEn: 'Measure comfortably around the base of the neck.',
    hintBn: 'গলার গোড়া ঘুরিয়ে আরামদায়ক মাপ নিন।'
  },
  {
    key: 'length',
    aliases: ['length', 'kameez length', 'shirt length', 'salwar length', 'দৈর্ঘ্য', 'লম্বা'],
    defaultEn: 'Length',
    defaultBn: 'দৈর্ঘ্য',
    min: 12,
    max: 68,
    defaultInch: 29,
    diagram: 'length',
    category: 'full',
    hintEn: 'Measure vertically from top shoulder down to the desired hem.',
    hintBn: 'কাঁধের উপর থেকে কাঙ্ক্ষিত নিচ পর্যন্ত লম্বা মাপ দিন।'
  },
  {
    key: 'inseam',
    aliases: ['inseam', 'ইনসিম'],
    defaultEn: 'Inseam',
    defaultBn: 'ইনসিম',
    min: 14,
    max: 45,
    defaultInch: 30,
    diagram: 'length',
    category: 'lower',
    hintEn: 'Measure inside leg from crotch down to ankle.',
    hintBn: 'পায়ের ভেতরের অংশ থেকে গোড়ালি পর্যন্ত মাপ নিন।'
  },
  {
    key: 'thigh',
    aliases: ['thigh', 'থাই'],
    defaultEn: 'Thigh',
    defaultBn: 'থাই',
    min: 12,
    max: 38,
    defaultInch: 22,
    diagram: 'waist',
    category: 'lower',
    hintEn: 'Measure around the fullest part of the upper thigh.',
    hintBn: 'উরুর সবচেয়ে প্রশস্ত অংশ ঘুরিয়ে মাপ নিন।'
  },
  {
    key: 'armhole',
    aliases: ['armhole', 'arm hole', 'আর্মহোল', 'মোহরা'],
    defaultEn: 'Armhole',
    defaultBn: 'আর্মহোল',
    min: 6,
    max: 28,
    defaultInch: 16,
    diagram: 'sleeve',
    category: 'upper',
    hintEn: 'Measure around the shoulder armhole loop.',
    hintBn: 'বগল ও কাঁধ ঘুরিয়ে আর্মহোলের মাপ নিন।'
  },
  {
    key: 'bottom',
    aliases: ['bottom', 'hem', 'ankle', 'cuff', 'বটম', 'মুহুরি'],
    defaultEn: 'Bottom',
    defaultBn: 'বটম',
    min: 6,
    max: 32,
    defaultInch: 14,
    diagram: 'length',
    category: 'lower',
    hintEn: 'Measure opening width at the bottom hem or cuff.',
    hintBn: 'নিচের পাড় বা পায়ের মুখের প্রশস্ততা মাপুন।'
  }
];

export function parseMeasurementPromptLabel(rawPrompt: string): { nameEn: string; nameBn: string } {
  const clean = String(rawPrompt || '').trim();
  const slashIdx = clean.indexOf('/');
  if (slashIdx === -1) {
    return { nameEn: clean, nameBn: clean };
  }
  const left = clean.slice(0, slashIdx).trim();
  const right = clean.slice(slashIdx + 1).trim();
  if (left && right) {
    return { nameEn: left, nameBn: right };
  }
  const fallback = left || right || clean;
  return { nameEn: fallback, nameBn: fallback };
}

export function formatPromptFromField(field: {
  nameEn?: string;
  nameBn?: string;
  label_en?: string;
  label_bn?: string;
}): string {
  const en = String(field.nameEn || field.label_en || '').trim();
  const bn = String(field.nameBn || field.label_bn || '').trim();
  if (en && bn && en !== bn) return `${en} / ${bn}`;
  return en || bn;
}

function normalizeToken(val: string): string {
  return String(val || '')
    .toLowerCase()
    .replace(/[^a-z0-9\u0980-\u09ff]+/g, ' ')
    .trim();
}

function slugifyAscii(val: string): string {
  return String(val || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

function findSpecForLabel(nameEn: string, nameBn: string): KnownMeasurementSpec | undefined {
  const nEn = normalizeToken(nameEn);
  const nBn = normalizeToken(nameBn);
  for (const spec of KNOWN_SPECS) {
    if (
      spec.aliases.some(
        (alias) =>
          nEn === alias ||
          nBn === alias ||
          nEn.includes(alias) ||
          nBn.includes(alias)
      )
    ) {
      return spec;
    }
  }
  return undefined;
}

export function buildDefaultSchemaFieldForPrompt(
  rawPrompt: string,
  index = 0
): MeasurementSchemaField {
  const { nameEn, nameBn } = parseMeasurementPromptLabel(rawPrompt);
  const spec = findSpecForLabel(nameEn, nameBn);
  const slugEn = slugifyAscii(nameEn);
  const key = spec?.key || slugEn || `custom_${index + 1}`;
  const min = spec?.min ?? 1;
  const max = spec?.max ?? 100;
  const def = spec?.defaultInch ?? 18;
  return {
    key,
    label_en: nameEn,
    label_bn: nameBn,
    required: true,
    min,
    max,
    default: Math.min(max, Math.max(min, def)),
    diagram: spec?.diagram || 'shoulder',
    hint_en: spec?.hintEn || `Enter ${nameEn} measurement in inches.`,
    hint_bn: spec?.hintBn || `${nameBn} এর সঠিক মাপ লিখুন।`,
    step: 0.25
  };
}

export interface SyncedMeasurementResult {
  measurementSchema: string[];
  measurementFields: MeasurementField[];
  measurement_schema: MeasurementSchema;
}

export function syncMeasurementPromptsToFields(
  prompts: string[],
  existingFields?: MeasurementField[] | null,
  existingSchema?: MeasurementSchema | null
): SyncedMeasurementResult {
  const cleanPrompts = prompts.map((p) => String(p || '').trim()).filter(Boolean);
  const defaultUnit = existingSchema?.default_unit || 'inch';

  if (cleanPrompts.length === 0) {
    return {
      measurementSchema: [],
      measurementFields: [],
      measurement_schema: {
        fields: [],
        default_unit: defaultUnit
      }
    };
  }

  const prevLegacy = Array.isArray(existingFields) ? existingFields : [];
  const prevSchema = Array.isArray(existingSchema?.fields) ? existingSchema.fields : [];
  const usedKeys = new Set<string>();

  const nextFields: MeasurementField[] = [];
  const nextSchemaFields: MeasurementSchemaField[] = [];

  cleanPrompts.forEach((rawPrompt, index) => {
    const { nameEn, nameBn } = parseMeasurementPromptLabel(rawPrompt);
    const nEn = normalizeToken(nameEn);
    const nBn = normalizeToken(nameBn);
    const slugEn = slugifyAscii(nameEn);

    const indexedSchema =
      prevSchema.length === cleanPrompts.length &&
      prevSchema[index] &&
      !usedKeys.has(prevSchema[index].key)
        ? prevSchema[index]
        : undefined;

    const matchedSchema =
      (indexedSchema &&
      (normalizeToken(indexedSchema.label_en) === nEn ||
        (nBn && normalizeToken(indexedSchema.label_bn) === nBn) ||
        formatPromptFromField(indexedSchema) === rawPrompt)
        ? indexedSchema
        : undefined) ||
      prevSchema.find((f) => {
        const fk = slugifyAscii(f.key);
        return (
          !usedKeys.has(f.key) &&
          (normalizeToken(f.label_en) === nEn ||
            (nBn && normalizeToken(f.label_bn) === nBn) ||
            (slugEn && fk === slugEn))
        );
      });

    const matchedLegacy = prevLegacy.find((f) => {
      const fk = slugifyAscii(f.key || f.id);
      return (
        !usedKeys.has(f.key || f.id) &&
        (normalizeToken(f.nameEn) === nEn ||
          (nBn && normalizeToken(f.nameBn) === nBn) ||
          (slugEn && fk === slugEn) ||
          (matchedSchema && (f.key || f.id) === matchedSchema.key))
      );
    });

    const spec = findSpecForLabel(nameEn, nameBn);

    let baseKey =
      matchedSchema?.key ||
      matchedLegacy?.key ||
      matchedLegacy?.id ||
      slugEn ||
      spec?.key ||
      `custom_${index + 1}`;

    if (usedKeys.has(baseKey)) {
      let suffix = 2;
      while (usedKeys.has(`${baseKey}_${suffix}`)) {
        suffix += 1;
      }
      baseKey = `${baseKey}_${suffix}`;
    }
    usedKeys.add(baseKey);

    const rawMin = Number(matchedSchema?.min ?? matchedLegacy?.minInch ?? spec?.min ?? 1);
    const rawMax = Number(matchedSchema?.max ?? matchedLegacy?.maxInch ?? spec?.max ?? 100);
    const min = isNaN(rawMin) ? 1 : rawMin;
    const max = isNaN(rawMax) || rawMax <= min ? min + 10 : rawMax;
    const rawDefault = Number(
      matchedSchema?.default ?? matchedLegacy?.defaultInch ?? spec?.defaultInch ?? 18
    );
    const defaultVal = Math.min(max, Math.max(min, isNaN(rawDefault) ? min : rawDefault));
    const diagram = matchedSchema?.diagram || matchedLegacy?.diagram || spec?.diagram || 'shoulder';
    const resolvedImage = matchedSchema
      ? typeof matchedSchema.image === 'string' && matchedSchema.image.trim()
        ? matchedSchema.image.trim()
        : undefined
      : typeof matchedLegacy?.image === 'string' && matchedLegacy.image.trim()
      ? matchedLegacy.image.trim()
      : undefined;
    const category = matchedLegacy?.category || spec?.category || 'upper';
    const hintEn =
      matchedSchema?.hint_en !== undefined
        ? matchedSchema.hint_en
        : matchedLegacy?.hintEn ||
          matchedLegacy?.description ||
          spec?.hintEn ||
          `Enter ${nameEn} measurement in inches.`;
    const hintBn =
      matchedSchema?.hint_bn !== undefined
        ? matchedSchema.hint_bn
        : matchedLegacy?.hintBn ||
          spec?.hintBn ||
          `${nameBn} এর সঠিক মাপ লিখুন।`;
    const required = matchedSchema?.required ?? matchedLegacy?.required ?? true;
    const rawStep = Number(matchedSchema?.step ?? matchedLegacy?.step ?? 0.25);
    const step = !isNaN(rawStep) && rawStep > 0 ? rawStep : 0.25;

    nextFields.push({
      id: matchedLegacy?.id && !nextFields.some((x) => x.id === matchedLegacy.id) ? matchedLegacy.id : baseKey,
      key: baseKey,
      nameEn,
      nameBn,
      description: matchedLegacy?.description || hintEn,
      minInch: min,
      maxInch: max,
      defaultInch: defaultVal,
      required,
      unit: matchedLegacy?.unit || 'inch',
      step,
      diagram,
      ...(resolvedImage ? { image: resolvedImage } : {}),
      category,
      hintEn,
      hintBn
    });

    nextSchemaFields.push({
      key: baseKey,
      label_en: nameEn,
      label_bn: nameBn,
      required,
      min,
      max,
      default: defaultVal,
      diagram,
      ...(resolvedImage ? { image: resolvedImage } : {}),
      hint_en: hintEn,
      hint_bn: hintBn,
      description: matchedSchema?.description || hintEn,
      step
    });
  });

  return {
    measurementSchema: cleanPrompts,
    measurementFields: nextFields,
    measurement_schema: {
      fields: nextSchemaFields,
      default_unit: defaultUnit
    }
  };
}

/**
 * Ensures any loaded garment whose `measurementSchema` string array was edited
 * stays synchronized with `measurementFields` and `measurement_schema`.
 */
export function normalizeGarmentMeasurementSync<T extends Record<string, any>>(garment: T): T {
  if (!garment || !Array.isArray(garment.measurementSchema)) {
    return garment;
  }

  const schemaPrompts = garment.measurementSchema
    .map((x: any) => String(x || '').trim())
    .filter(Boolean);

  const existingSchemaFields: MeasurementSchemaField[] = Array.isArray(garment.measurement_schema?.fields)
    ? garment.measurement_schema.fields
    : [];
  const existingLegacyFields: MeasurementField[] = Array.isArray(garment.measurementFields)
    ? garment.measurementFields
    : [];

  const currentComparable = (
    existingSchemaFields.length > 0
      ? existingSchemaFields.map((f) => formatPromptFromField(f))
      : existingLegacyFields.map((f) => formatPromptFromField(f))
  ).filter(Boolean);

  const inSync =
    schemaPrompts.length === currentComparable.length &&
    schemaPrompts.every((p, idx) => p === currentComparable[idx]) &&
    (schemaPrompts.length === 0
      ? existingSchemaFields.length === 0 && existingLegacyFields.length === 0
      : existingSchemaFields.length === schemaPrompts.length &&
        existingLegacyFields.length === schemaPrompts.length);

  if (inSync) {
    return garment;
  }

  const synced = syncMeasurementPromptsToFields(
    schemaPrompts,
    existingLegacyFields,
    garment.measurement_schema
  );

  return {
    ...garment,
    measurementSchema: synced.measurementSchema,
    measurementFields: synced.measurementFields,
    measurement_schema: synced.measurement_schema
  };
}
