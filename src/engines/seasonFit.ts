// seasonFit.ts
// Does a planted crop actually fit the season it was planted in? Only
// matters for frost-tender annuals (tomatoes, squash, beans...): frost
// kills them, and they need a run of warm weeks to produce. Everything
// else (cool-season crops, perennials, trees) is left alone, since frost
// doesn't end their season.
//
// Without this, a zucchini marked planted in November got summer advice
// ("plants sprawl quickly, keep watering") and a tomato planted in May
// still showed "peak production" in December.

import { CropKey } from './scheduleEngine';
import { GardenProfile } from '../types';
import { addWeeks, effectiveFirstFrostMonthDay, parseMonthDay, plantingWindowsFor } from './plantingGuide';
import { SEASON_SHAPE } from '../plantStageContent';
import { cropLabel } from '../cropMeta';

/** Annuals that frost kills outright, ending their season. */
export const FROST_TENDER_ANNUALS = new Set<CropKey>([
  'tomatoes', 'cucumbers', 'peppers', 'basil', 'potatoes', 'squash', 'corn', 'beans', 'zucchini',
  'pumpkin', 'eggplant', 'okra', 'sweetpotatoes', 'watermelon', 'cantaloupe', 'tomatillos',
  'marigold', 'zinnia', 'sunflower', 'cosmos', 'nasturtium', 'dahlias',
]);

/** Planted more than this long before the last spring frost counts as
 * planted in frost season, not just a little early. */
const EARLY_GRACE_WEEKS = 3;

export type SeasonFit =
  | { kind: 'ok' }
  /** Planted a little before the last spring frost: fine, but cover it on cold nights. */
  | { kind: 'early'; lastFrost: Date }
  /** Planted well inside frost season: very unlikely to make it. */
  | { kind: 'frostSeason'; lastFrost: Date; nextPlant: Date | null }
  /** Planted too late to finish before the warm season ends. */
  | { kind: 'late'; seasonEnd: Date; nextPlant: Date | null }
  /** The warm season has ended (first fall frost, or cold weather in a mild winter). */
  | { kind: 'over'; seasonEnd: Date; nextPlant: Date | null };

function startOfDay(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

function occurrences(monthDay: string, around: Date): Date[] {
  const y = around.getFullYear();
  return [y - 1, y, y + 1, y + 2].map((year) => parseMonthDay(monthDay, year));
}

/** The next spring date to plant this crop outdoors, after `today`. */
function nextSpringPlanting(profile: GardenProfile, crop: CropKey, today: Date): Date | null {
  const dates = plantingWindowsFor(crop, profile.frostDates, today)
    .filter((w) => w.season === 'spring' && w.outdoorDate.getTime() > today.getTime())
    .map((w) => w.outdoorDate)
    .sort((a, b) => a.getTime() - b.getTime());
  return dates[0] ?? null;
}

/** How a planted crop fits the season. `plantedOn` overrides the saved
 * planted date (used to check a planting before it's saved). */
export function seasonFit(profile: GardenProfile, crop: CropKey, today: Date = new Date(), plantedOn?: Date): SeasonFit {
  if (!FROST_TENDER_ANNUALS.has(crop)) return { kind: 'ok' };
  const lastMD = profile.frostDates?.lastFrostMonthDay;
  // When the warm season ends: the first fall frost, or, where that's
  // missing or unusually late (mild winters), a typical mid-November date.
  // Summer crops stop growing in cool, short days even without frost; this
  // is the same date the planting windows already use for a tomato's
  // season end.
  const firstMD = effectiveFirstFrostMonthDay(profile.frostDates);
  // No frost season at all where they live (or no estimate yet): nothing to check.
  if (!lastMD || !firstMD) return { kind: 'ok' };
  const plantedIso = plantedOn ? plantedOn.toISOString() : profile.plantedDates?.[crop];
  if (!plantedIso) return { kind: 'ok' };
  const planted = startOfDay(new Date(plantedIso));
  const now = startOfDay(today);

  // The first fall frost after it went in, and the last spring frost before that.
  const firstFrost = occurrences(firstMD, planted).find((d) => d.getTime() >= planted.getTime());
  if (!firstFrost) return { kind: 'ok' };
  const lastFrost = occurrences(lastMD, firstFrost)
    .filter((d) => d.getTime() < firstFrost.getTime())
    .sort((a, b) => b.getTime() - a.getTime())[0];

  if (now.getTime() >= firstFrost.getTime()) {
    return { kind: 'over', seasonEnd: firstFrost, nextPlant: nextSpringPlanting(profile, crop, today) };
  }
  if (lastFrost && planted.getTime() < lastFrost.getTime()) {
    if (now.getTime() >= lastFrost.getTime()) return { kind: 'ok' }; // made it through
    const weeksEarly = (lastFrost.getTime() - planted.getTime()) / (7 * 86400000);
    return weeksEarly > EARLY_GRACE_WEEKS
      ? { kind: 'frostSeason', lastFrost, nextPlant: nextSpringPlanting(profile, crop, today) }
      : { kind: 'early', lastFrost };
  }
  const weeks = SEASON_SHAPE[crop]?.weeks ?? 12;
  if (addWeeks(planted, weeks).getTime() > firstFrost.getTime()) {
    return { kind: 'late', seasonEnd: firstFrost, nextPlant: nextSpringPlanting(profile, crop, today) };
  }
  return { kind: 'ok' };
}

function day(d: Date): string {
  return d.toLocaleDateString(undefined, { month: 'long', day: 'numeric' });
}

export interface SeasonNote {
  headline: string;
  detail: string;
  icon: string;
}

/** What My Garden and the plant page show in place of the usual growth
 * tip, when the crop doesn't fit the season. Null when it does. */
export function seasonNote(profile: GardenProfile, crop: CropKey, today: Date = new Date()): SeasonNote | null {
  const fit = seasonFit(profile, crop, today);
  const label = cropLabel(crop);
  const weeks = SEASON_SHAPE[crop]?.weeks ?? 12;
  const next = (d: Date | null, lead: string) => (d ? ` ${lead} ${day(d)}.` : '');
  switch (fit.kind) {
    case 'ok':
      return null;
    case 'over':
      return {
        headline: "Season's over",
        icon: '🍂',
        detail: `Cold weather ends the season for ${label}. Harvest anything left, then pull the plants and compost them.${next(fit.nextPlant, 'Next spring, plant around')}`,
      };
    case 'late':
      return {
        headline: 'Planted late',
        icon: '❄️',
        detail: `This crop needs about ${weeks} weeks of warm weather to produce, and the warm season here ends around ${day(fit.seasonEnd)}. It likely won't have time, so cover it on cold nights and pick what you can.${next(fit.nextPlant, 'Next year, plant around')}`,
      };
    case 'frostSeason':
      return {
        headline: 'Planted in frost season',
        icon: '❄️',
        detail: `${label} can't survive frost, and frost is likely until about ${day(fit.lastFrost)}. Keep it covered on cold nights, or replant once it's warmer.${next(fit.nextPlant, 'The best time to plant is around')}`,
      };
    case 'early':
      return {
        headline: 'Planted a little early',
        icon: '❄️',
        detail: `Frost is still possible until about ${day(fit.lastFrost)}. Cover ${label} on cold nights until then.`,
      };
  }
}

/** A heads-up before saving a planting that won't fit the season (late or
 * in frost season). Null when it fits, or is only a little early. */
export function plantingWarning(
  profile: GardenProfile,
  crop: CropKey,
  plantedOn: Date,
  today: Date = new Date()
): { title: string; body: string } | null {
  const fit = seasonFit(profile, crop, today, plantedOn);
  const label = cropLabel(crop);
  const weeks = SEASON_SHAPE[crop]?.weeks ?? 12;
  const best = (d: Date | null) => (d ? ` The best time to plant is around ${day(d)}.` : '');
  if (fit.kind === 'late') {
    return {
      title: `${label} needs warm weather`,
      body: `It needs about ${weeks} weeks of warm weather to produce, and the warm season here ends around ${day(fit.seasonEnd)}, so it likely won't have time.${best(fit.nextPlant)}`,
    };
  }
  if (fit.kind === 'frostSeason') {
    return {
      title: `${label} needs warm weather`,
      body: `It can't survive frost, and frost is likely where you are until about ${day(fit.lastFrost)}.${best(fit.nextPlant)}`,
    };
  }
  if (fit.kind === 'over') {
    return {
      title: `${label} needs warm weather`,
      body: `The warm season here has already ended for this year.${best(fit.nextPlant)}`,
    };
  }
  return null;
}

/** Whether frost has ended this crop's season. */
export function isSeasonOver(profile: GardenProfile, crop: CropKey, today: Date = new Date()): boolean {
  return seasonFit(profile, crop, today).kind === 'over';
}

/** True when the usual growth-stage advice doesn't apply (season over,
 * planted late, or planted in frost season). */
export function isOutOfSeason(profile: GardenProfile, crop: CropKey, today: Date = new Date()): boolean {
  const k = seasonFit(profile, crop, today).kind;
  return k === 'over' || k === 'late' || k === 'frostSeason';
}
