export interface PriceBracket {
  id: string;
  labelEn: string;
  labelBn: string;
  min: number;
  max: number | null;
}

export function toggleArrayValue(arr: string[], value: string): string[] {
  return arr.includes(value) ? arr.filter((v) => v !== value) : [...arr, value];
}

export function parseCsvParam(
  params: URLSearchParams,
  keys: string[],
  lowercase = false
): string[] {
  for (const key of keys) {
    const raw = params.get(key);
    if (raw) {
      return raw
        .split(',')
        .map((s) => (lowercase ? s.trim().toLowerCase() : s.trim()))
        .filter((s) => Boolean(s) && s.toLowerCase() !== 'all');
    }
  }
  return [];
}

function roundToNiceStep(value: number, step: number): number {
  return Math.round(value / step) * step;
}

function pickRoundingStep(span: number): number {
  if (span <= 300) return 50;
  if (span <= 1000) return 100;
  if (span <= 3000) return 250;
  if (span <= 8000) return 500;
  return 1000;
}

function formatTaka(n: number): string {
  return `৳${n.toLocaleString('en-US')}`;
}

/**
 * Dynamically generates 2-4 clean BDT price brackets from actual catalog prices
 * so Admin price edits or new products automatically adapt the filter tiers.
 */
export function buildDynamicPriceBrackets(prices: number[]): PriceBracket[] {
  const valid = prices
    .filter((p) => typeof p === 'number' && Number.isFinite(p) && p > 0)
    .sort((a, b) => a - b);

  if (valid.length < 2) return [];

  const minPrice = valid[0];
  const maxPrice = valid[valid.length - 1];
  const span = maxPrice - minPrice;
  if (span < 50) return [];

  const step = pickRoundingStep(span);
  const rawCuts: number[] = [];

  if (valid.length >= 6 && span >= step * 3) {
    // 3 brackets based on 33rd & 66th percentiles rounded to nice steps
    const p33 = valid[Math.floor(valid.length * 0.33)];
    const p66 = valid[Math.floor(valid.length * 0.66)];
    const c1 = roundToNiceStep(p33, step);
    const c2 = roundToNiceStep(p66, step);
    if (c1 > minPrice && c1 < maxPrice) rawCuts.push(c1);
    if (c2 > (rawCuts[0] ?? minPrice) && c2 < maxPrice) rawCuts.push(c2);
  } else {
    // 2 brackets around the midpoint
    const mid = roundToNiceStep((minPrice + maxPrice) / 2, step);
    if (mid > minPrice && mid < maxPrice) rawCuts.push(mid);
  }

  // Fallback if percentile rounding collapsed cuts
  if (rawCuts.length === 0) {
    const mid = Math.round((minPrice + maxPrice) / 2 / 50) * 50;
    if (mid > minPrice && mid < maxPrice) rawCuts.push(mid);
  }
  if (rawCuts.length === 0) return [];

  const cuts = Array.from(new Set(rawCuts)).sort((a, b) => a - b);
  const brackets: PriceBracket[] = [];

  // First bracket: Under cuts[0]
  brackets.push({
    id: `0-${cuts[0]}`,
    labelEn: `Under ${formatTaka(cuts[0])}`,
    labelBn: `${formatTaka(cuts[0])}-এর নিচে`,
    min: 0,
    max: cuts[0] - 0.001,
  });

  // Middle brackets
  for (let i = 0; i < cuts.length - 1; i++) {
    const low = cuts[i];
    const high = cuts[i + 1];
    brackets.push({
      id: `${low}-${high}`,
      labelEn: `${formatTaka(low)} – ${formatTaka(high)}`,
      labelBn: `${formatTaka(low)} – ${formatTaka(high)}`,
      min: low,
      max: high,
    });
  }

  // Last bracket: cuts[last]+
  const lastCut = cuts[cuts.length - 1];
  brackets.push({
    id: `${lastCut}+`,
    labelEn: `${formatTaka(lastCut)}+`,
    labelBn: `${formatTaka(lastCut)}+`,
    min: lastCut + (cuts.length > 1 ? 0.001 : 0),
    max: null,
  });

  // Ensure every generated bracket actually contains at least 1 item
  return brackets.filter((b) =>
    valid.some((p) => p >= b.min && (b.max === null || p <= b.max))
  );
}

export function matchesPriceBrackets(
  price: number,
  selectedBracketIds: string[],
  brackets: PriceBracket[]
): boolean {
  if (selectedBracketIds.length === 0) return true;
  return selectedBracketIds.some((id) => {
    const b = brackets.find((br) => br.id === id);
    if (!b) return false;
    return price >= b.min && (b.max === null || price <= b.max);
  });
}

/**
 * Standard faceted cross-filtering: applies all active facet predicates EXCEPT `excludeFacet`
 * so sibling values in the same facet remain selectable with accurate live counts.
 */
export function crossFilterItems<T, K extends string>(
  items: T[],
  predicates: Record<K, (item: T) => boolean>,
  excludeFacet?: K
): T[] {
  const keys = Object.keys(predicates) as K[];
  return items.filter((item) => {
    for (const k of keys) {
      if (k === excludeFacet) continue;
      if (!predicates[k](item)) return false;
    }
    return true;
  });
}

/**
 * Counts how many unique items carry each facet value.
 */
export function countFacetValues<T>(
  items: T[],
  getValues: (item: T) => string[]
): Map<string, number> {
  const counts = new Map<string, number>();
  for (const item of items) {
    const uniqueVals = new Set(getValues(item));
    uniqueVals.forEach((v) => {
      if (!v) return;
      counts.set(v, (counts.get(v) || 0) + 1);
    });
  }
  return counts;
}
