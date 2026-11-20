// kitchenEngine.ts
// The numbers behind "You grew $84 of food": what each pick would cost at
// the store, the season total, and turning "4 cucumbers" or "a bowl of
// spinach" into an estimated weight. Pure, so it's unit tested.
//
// Money wording (decided 2026-11-15): "You grew $84 of food", "about $3.80
// at the store". Never "saved", and nothing that sounds like resale value.
// The season is the calendar year, like the Season Recap.

import { GardenProfile, HarvestEntry } from '../types';
import { CropKey } from './scheduleEngine';
import { KITCHEN, PickMeasure, Scoop } from '../content/kitchen';
import { recipeFor } from '../content/recipes';
import { cropInSentence, cropLabel } from '../cropMeta';

export function measureFor(crop: CropKey | string): PickMeasure | null {
  return KITCHEN[crop as CropKey]?.measure ?? null;
}

/** What a pick would cost at the store, in dollars (0 for crops with no
 * price, like "Something else" or a flower). */
export function pickValue(entry: Pick<HarvestEntry, 'crop' | 'weightLbs'>): number {
  const price = KITCHEN[entry.crop as CropKey]?.pricePerLb ?? 0;
  return Math.max(0, entry.weightLbs) * price;
}

export interface SeasonTotals {
  dollars: number;
  lbs: number;
  /** Crops by store value, highest first. */
  topCrops: { crop: CropKey; dollars: number; lbs: number }[];
}

export function seasonTotals(profile: GardenProfile, year: number): SeasonTotals {
  const byCrop = new Map<CropKey, { dollars: number; lbs: number }>();
  let dollars = 0;
  let lbs = 0;
  for (const h of profile.harvests ?? []) {
    if (new Date(h.dateISO).getFullYear() !== year) continue;
    const value = pickValue(h);
    dollars += value;
    lbs += h.weightLbs;
    const cur = byCrop.get(h.crop) ?? { dollars: 0, lbs: 0 };
    byCrop.set(h.crop, { dollars: cur.dollars + value, lbs: cur.lbs + h.weightLbs });
  }
  const topCrops = Array.from(byCrop.entries())
    .map(([crop, v]) => ({ crop, ...v }))
    .sort((a, b) => b.dollars - a.dollars || b.lbs - a.lbs);
  return { dollars, lbs, topCrops };
}

/** "$84" for bigger amounts, "$3.80" under $10, "$0" for nothing. */
export function formatDollars(amount: number): string {
  if (amount <= 0) return '$0';
  if (amount >= 10) return `$${Math.round(amount).toLocaleString('en-US')}`;
  return `$${amount.toFixed(2)}`;
}

/** A crop's name mid-sentence: "spinach", but "Brussels sprouts" keeps
 * its capital. */
const inSentence = cropInSentence;

/** A scoop pick can carry a count too: "3 handfuls". */
export type CountInput = { count: number } | { scoop: Scoop; count?: number };

export const SCOOP_LABEL: Record<Scoop, string> = { handful: 'A handful', bowl: 'A bowl', bigBowl: 'A big bowl' };

/** Estimated pounds for a counted or scooped pick, or null if the crop
 * can't be logged that way (or the count isn't a positive number). */
export function estimateLbs(crop: CropKey | string, input: CountInput): number | null {
  const m = measureFor(crop);
  if (!m) return null;
  if (!('scoop' in input)) {
    if (m.kind !== 'each' || !(input.count > 0)) return null;
    return Math.round(input.count * m.lbs * 100) / 100;
  }
  if (m.kind !== 'scoop') return null;
  const n = input.count ?? 1;
  if (!(n > 0)) return null;
  return Math.round(m.lbs[input.scoop] * n * 100) / 100;
}

/** The note a counted pick saves with: "4 cucumbers", "1 head",
 * "A bowl of spinach". */
export function countNote(crop: CropKey | string, input: CountInput): string {
  const m = measureFor(crop);
  if (!('scoop' in input) && m?.kind === 'each') {
    const n = input.count;
    const unit = n === 1 ? m.one : m.many;
    const label = inSentence(crop);
    // "4 cucumbers" already names the crop; "2 heads" needs it.
    return unit === label.toLowerCase() || label.toLowerCase().includes(unit) || unit.includes(label.toLowerCase().replace(/s$/, ''))
      ? `${n} ${unit}`
      : `${n} ${unit} of ${label}`;
  }
  if ('scoop' in input) {
    const n = input.count ?? 1;
    if (input.scoop === 'handful' && n !== 1) return `${n} handfuls of ${inSentence(crop)}`;
    return `${SCOOP_LABEL[input.scoop]} of ${inSentence(crop)}`;
  }
  return cropLabel(crop);
}

/** How to keep a crop once it's picked: its star recipe's "Keep it" line,
 * or the kitchen note for crops without a recipe yet. */
export function storageFor(crop: CropKey | string): string | null {
  return recipeFor(crop)?.keep ?? KITCHEN[crop as CropKey]?.keep ?? null;
}
