// recipeEngine.ts
// Which star recipe the "Cook from your garden" card on Home shows today.
// Plan (plans/harvest-to-kitchen.md, "Home recipe card"):
//   - Prefer recipes for crops ready to pick now, then crops picked this
//     season, then crops in the garden, then whatever is in season where
//     they live.
//   - Stable for the whole day (it doesn't jump around while the app is
//     open), a different one each day, never yesterday's twice in a row.
//   - Free for everyone.

import { GardenProfile } from '../types';
import { CropKey } from './scheduleEngine';
import { effectiveBucket, harvestWindowStart } from './taskEngine';
import { isOutOfSeason } from './seasonFit';
import { Recipe, RECIPES, recipeFor, recipesFor } from '../content/recipes';
import { CROP_CATEGORY, CROP_META, cropLabel } from '../cropMeta';

function dayNumber(d: Date): number {
  // Local calendar day, so the pick changes at midnight where they are.
  return Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86400000);
}

function isNorthern(profile: GardenProfile): boolean {
  if (profile.frostDates) return profile.frostDates.isNorthernHemisphere;
  const lat = profile.location?.lat;
  return lat == null ? true : lat >= 0;
}

/** Berries, vines and perennial vegetables: their "established" stage is
 * ongoing care, not a harvest (TestFlight note 2026-11-20: asparagus and
 * blueberries showed up as "ready to pick" in November). Trees too. */
const PERENNIALS = new Set<string>(['asparagus', 'rhubarb', 'strawberries', 'blueberries', 'raspberries', 'blackberries', 'grapes']);

export function isPerennial(crop: CropKey): boolean {
  return PERENNIALS.has(crop) || CROP_CATEGORY[crop] === 'tree';
}

/** Whether a garden crop is ready to pick today. Annuals: in their last
 * stage and still in season. Perennials: only in their local harvest
 * months (from the crop's recipe; none known means never claim it), and
 * not in the first year after planting, when they're still establishing. */
export function isReadyToPick(profile: GardenProfile, crop: CropKey, today: Date): boolean {
  if (effectiveBucket(profile, crop, today) !== 'w8' || isOutOfSeason(profile, crop, today)) return false;
  if (!isPerennial(crop)) {
    // "Planted 8+ weeks ago" isn't "ready": garlic and celery take months
    // (TestFlight note 2026-11-20). Ready once the estimated harvest window
    // (planted date + the crop's season shape) has opened.
    const start = harvestWindowStart(profile, crop, today);
    return !!start && start.getTime() <= today.getTime();
  }
  const months = recipeFor(crop)?.harvestMonths;
  if (!months) return false;
  const month = today.getMonth() + 1;
  const localMonth = isNorthern(profile) ? month : ((month + 5) % 12) + 1;
  if (!months.includes(localMonth)) return false;
  const planted = profile.plantedDates?.[crop];
  if (planted && today.getTime() - new Date(planted).getTime() < 365 * 86400000) return false;
  return true;
}

/** Candidate recipes, best first, in tiers: ready to pick, picked this
 * year, in the garden, in season locally. Tiers are merged from the top
 * until there are at least two recipes to rotate between, so one ready crop
 * doesn't show the same recipe every single day. */
export function recipePool(profile: GardenProfile, today: Date, recipes: Recipe[] = RECIPES): Recipe[] {
  const byCrop = new Map(recipes.map((r) => [r.crop, r]));
  const garden = profile.crops.filter((c): c is CropKey => c !== 'other' && byCrop.has(c));

  const ready = garden.filter((c) => isReadyToPick(profile, c, today));
  const year = today.getFullYear();
  const picked = (profile.harvests ?? [])
    .filter((h) => new Date(h.dateISO).getFullYear() === year)
    .map((h) => h.crop)
    .filter((c) => byCrop.has(c));
  const month = today.getMonth() + 1;
  const localMonth = isNorthern(profile) ? month : ((month + 5) % 12) + 1;
  const inSeason = recipes.filter((r) => r.harvestMonths.includes(localMonth)).map((r) => r.crop);

  const tiers: CropKey[][] = [ready, picked, garden, inSeason, recipes.map((r) => r.crop)];
  const pool: CropKey[] = [];
  for (const tier of tiers) {
    for (const c of tier) if (!pool.includes(c)) pool.push(c);
    if (pool.length >= 2) break;
  }
  return pool.map((c) => byCrop.get(c)!);
}

/** Every recipe for the pool's crops, taken in rounds (each crop's first
 * recipe, then each crop's second, and so on), so the extra recipes come
 * round as often as the stars do. */
function rotation(profile: GardenProfile, day: Date, recipes: Recipe[]): Recipe[] {
  const lists = recipePool(profile, day, recipes).map((star) => (recipes === RECIPES ? recipesFor(star.crop) : [star]));
  const out: Recipe[] = [];
  for (let round = 0; lists.some((l) => l.length > round); round++) {
    for (const l of lists) if (l[round]) out.push(l[round]);
  }
  return out;
}

function rawPick(profile: GardenProfile, day: Date, recipes: Recipe[]): Recipe | null {
  const list = rotation(profile, day, recipes);
  return list.length ? list[dayNumber(day) % list.length] : null;
}

/** Today's recipe for the Home card, or null if there are none at all.
 * Steps through every recipe for the chosen crops one day at a time (extra
 * recipes from moreRecipes.ts included), never the same crop two days
 * running when there's another to show. */
export function dailyRecipe(profile: GardenProfile, today: Date, recipes: Recipe[] = RECIPES): Recipe | null {
  const list = rotation(profile, today, recipes);
  if (list.length === 0) return null;
  const i = dayNumber(today) % list.length;
  const yesterday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1);
  const prev = rawPick(profile, yesterday, recipes);
  for (let k = 0; k < list.length; k++) {
    const r = list[(i + k) % list.length];
    if (!prev || r.crop !== prev.crop) return r;
  }
  return list[i];
}

/** Which crop a garden ingredient is ("2 garlic cloves" is garlic), for its
 * photo. Falls back to the recipe's own crop. */
export function ingredientCrop(text: string, fallback: CropKey): CropKey {
  const t = text.toLowerCase();
  let best: { crop: CropKey; len: number } | null = null;
  for (const crop of Object.keys(CROP_META) as CropKey[]) {
    const label = cropLabel(crop).toLowerCase();
    const names = [label, label.replace(/ tree$/, ''), label.replace(/(es|s)$/, '')];
    for (const n of names) {
      if (n.length > 2 && new RegExp(`\\b${n}`).test(t) && (!best || n.length > best.len)) best = { crop, len: n.length };
    }
  }
  return best?.crop ?? fallback;
}
