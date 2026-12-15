import { toBengaliNumerals } from './currency';

export interface MeasurementLabelDef {
  key: string;
  en: string;
  bn: string;
}

export const MEASUREMENT_LABEL_MAP: Record<string, { en: string; bn: string }> = {
  chest: { en: 'Chest / Body', bn: 'বুকের মাপ' },
  bust: { en: 'Bust / Body', bn: 'বডি / বক্ষ' },
  waist: { en: 'Waist', bn: 'কোমর / পেট' },
  hip: { en: 'Hip', bn: 'হিপ' },
  shoulder: { en: 'Shoulder', bn: 'কাঁধ / তীড়া' },
  sleeve: { en: 'Sleeve', bn: 'হাতার লম্বা' },
  sleeve_length: { en: 'Sleeve Length', bn: 'হাতার লম্বা' },
  length: { en: 'Length', bn: 'লম্বা / ঝুল' },
  top_length: { en: 'Top Length', bn: 'উপরের ঝুল' },
  shirt_length: { en: 'Shirt Length', bn: 'শার্টের লম্বা' },
  panjabi_length: { en: 'Panjabi Length', bn: 'পাঞ্জাবির লম্বা' },
  kameez_length: { en: 'Kameez Length', bn: 'কামিজের লম্বা' },
  blouse_length: { en: 'Blouse Length', bn: 'ব্লাউজের লম্বা' },
  neck: { en: 'Neck / Collar', bn: 'গলা / কলার' },
  collar: { en: 'Collar', bn: 'কলার' },
  cuff: { en: 'Cuff / Wrist', bn: 'কাফ / কবজি' },
  wrist: { en: 'Wrist', bn: 'কবজি' },
  armhole: { en: 'Armhole', bn: 'বগল / আর্মহোল' },
  bicep: { en: 'Bicep', bn: 'বাহু' },
  pant_length: { en: 'Pant Length', bn: 'প্যান্টের লম্বা' },
  trouser_length: { en: 'Trouser Length', bn: 'প্যান্টের লম্বা' },
  salwar_length: { en: 'Salwar Length', bn: 'সালোয়ারের লম্বা' },
  pajama_length: { en: 'Pajama Length', bn: 'পায়জামার লম্বা' },
  inseam: { en: 'Inseam', bn: 'ইনসিম' },
  thigh: { en: 'Thigh', bn: 'থাই / উরু' },
  knee: { en: 'Knee', bn: 'হাঁটু' },
  bottom: { en: 'Bottom / Hem', bn: 'নিচের ঘের / মুহুরি' },
  bottom_flare: { en: 'Bottom Flare', bn: 'নিচের ঘের' },
  leg_opening: { en: 'Leg Opening', bn: 'পায়ের মুহুরি' },
  mohuri: { en: 'Mohuri', bn: 'মুহুরি' },
  front_neck: { en: 'Front Neck', bn: 'সামনের গলা' },
  back_neck: { en: 'Back Neck', bn: 'পেছনের গলা' },
  back_width: { en: 'Back Width', bn: 'পিঠের চওড়া' },
  cross_back: { en: 'Cross Back', bn: 'পিঠের মাপ' },
};

export const PRESET_MEASUREMENT_FIELDS: MeasurementLabelDef[] = [
  { key: 'chest', en: 'Chest / Body', bn: 'বুকের মাপ' },
  { key: 'waist', en: 'Waist', bn: 'কোমর / পেট' },
  { key: 'hip', en: 'Hip', bn: 'হিপ' },
  { key: 'shoulder', en: 'Shoulder', bn: 'কাঁধ / তীড়া' },
  { key: 'sleeve', en: 'Sleeve', bn: 'হাতার লম্বা' },
  { key: 'length', en: 'Length', bn: 'লম্বা / ঝুল' },
  { key: 'neck', en: 'Neck / Collar', bn: 'গলা / কলার' },
  { key: 'armhole', en: 'Armhole', bn: 'আর্মহোল' },
  { key: 'cuff', en: 'Cuff', bn: 'কাফ' },
  { key: 'pant_length', en: 'Pant / Salwar Length', bn: 'প্যান্ট / সালোয়ার লম্বা' },
  { key: 'thigh', en: 'Thigh', bn: 'থাই / উরু' },
  { key: 'bottom', en: 'Bottom / Mohuri', bn: 'মুহুরি / নিচের ঘের' },
];

export function formatMeasurementKeyLabel(rawKey: string, isBn: boolean): string {
  const normalized = String(rawKey || '')
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, '_');
  const direct = MEASUREMENT_LABEL_MAP[normalized];
  if (direct) return isBn ? direct.bn : direct.en;

  // Partial alias matching for custom field names
  for (const [k, def] of Object.entries(MEASUREMENT_LABEL_MAP)) {
    if (normalized.includes(k)) {
      return isBn ? def.bn : def.en;
    }
  }

  return String(rawKey || '')
    .replace(/[_-]+/g, ' ')
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}

export function formatGenderLabel(gender: string | undefined, isBn: boolean): string {
  const g = String(gender || '').toLowerCase();
  if (g === 'women' || g === 'female') return isBn ? 'নারী' : 'Women';
  if (g === 'kids' || g === 'child' || g === 'children') return isBn ? 'শিশু' : 'Kids';
  return isBn ? 'পুরুষ' : 'Men';
}

export function formatFitLabel(fit: string | undefined, isBn: boolean): string {
  const f = String(fit || '').toLowerCase();
  if (f === 'slim') return isBn ? 'স্লিম ফিট' : 'Slim Fit';
  if (f === 'loose' || f === 'relaxed' || f === 'comfort') return isBn ? 'ঢিলেঢালা ফিট' : 'Relaxed Fit';
  if (f === 'regular') return isBn ? 'রেগুলার ফিট' : 'Regular Fit';
  return fit || '';
}

export function formatMeasurementsForClipboard(params: {
  title: string;
  customerName?: string;
  phone?: string;
  garmentName?: string;
  fitPreference?: string;
  notes?: string;
  measurements: Record<string, any>;
  isBn: boolean;
}): string {
  const { title, customerName, phone, garmentName, fitPreference, notes, measurements, isBn } = params;
  const fmt = (val: number | string) => (isBn ? toBengaliNumerals(val) : String(val));
  const lines: string[] = [];
  lines.push(title);
  if (customerName || phone) {
    lines.push([customerName, phone].filter(Boolean).join(' · '));
  }
  if (garmentName) {
    const fitText = fitPreference ? ` (${formatFitLabel(fitPreference, isBn)})` : '';
    lines.push(`${isBn ? 'পোশাক' : 'Garment'}: ${garmentName}${fitText}`);
  }
  lines.push('---');
  for (const [k, v] of Object.entries(measurements || {})) {
    if (v === null || v === undefined || v === '') continue;
    lines.push(`${formatMeasurementKeyLabel(k, isBn)}: ${fmt(v as number | string)}"`);
  }
  if (notes) {
    lines.push(`${isBn ? 'নোট' : 'Note'}: ${notes}`);
  }
  return lines.join('\n');
}
