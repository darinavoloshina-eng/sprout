// taskEngine.ts
// Shared "what needs doing" logic for Home (today's checkable tasks) and
// Calendar (any date's read-only task list), plus completion + streak
// tracking. There is no separate tasks[] store — a task's identity is a
// stable, date-scoped id derived from what generates it (watering pattern
// or a crop-stage alert), and "completing" it just records a timestamp
// against that id. This keeps tasks always in sync with the live schedule
// instead of drifting out of date the way a stored, editable list would.

import { formatHandWater, formatRain } from '../utils/units';
import { CropKey, ScheduleResult, TimeOfDay, computeSchedule, wateringDaysOfWeek } from './scheduleEngine';
import { CARE_BUCKET_FOR, GardenAlert, getAlerts, PlantedBackdate, PlantedBucket } from './alertsEngine';
import { addWeeks, coolSeasonFirstFrostMonthDay, effectiveFirstFrostMonthDay, parseMonthDay, plantingGuidanceFor, SeedStartPlan, seedStartPlan } from './plantingGuide';
import { GardenProfile, FrostEstimate } from '../types';
import { colors } from '../theme';
import { CROP_CATEGORY, bedCrops, cropIcon, cropIconBg, cropInSentence, cropLabel } from '../cropMeta';
import { SEASON_SHAPE } from '../plantStageContent';
import { amazonProductUrl, amazonUrl } from '../affiliate';
import { isOutOfSeason, isSeasonOver, seasonFit } from './seasonFit';

export type TaskCategory = 'tend' | 'harvest' | 'feed' | 'prune' | 'seed';

export const CATEGORY_COLOR: Record<TaskCategory, string> = {
  tend: colors.mossGreen,
  harvest: colors.mustard,
  feed: colors.clay,
  prune: colors.pineDeep,
  seed: colors.seedBrown,
};

export const CATEGORY_LABEL: Record<TaskCategory, string> = {
  tend: 'Tend',
  harvest: 'Harvest',
  feed: 'Feed',
  prune: 'Prune',
  seed: 'Seeds',
};

export function categorize(text: string): TaskCategory {
  const t = text.toLowerCase();
  if (/collect seed|save seed/.test(t)) return 'seed';
  if (/harvest|pick|ripen|\bpull\b|\bcut your\b/.test(t)) return 'harvest';
  if (/feed|fertiliz/.test(t)) return 'feed';
  if (/prune|pinch|sucker/.test(t)) return 'prune';
  return 'tend';
}

export interface DailyTask {
  id: string;
  icon: string;
  iconBg: string;
  title: string;
  detail: string;
  category: TaskCategory;
  // Set only on 'feed' tasks (see getFeedReminders) — a "Buy now" link the
  // task row can render. Points at a plain Amazon search for now, not a
  // real affiliate link or a specific product; wiring in an actual
  // affiliate tag and per-crop product picks is a separate, later step.
  buyUrl?: string;
  // Set on seed-starting tasks — the task row links to the Seed starting
  // 101 guide (SeedStartingGuideScreen) for the how-to.
  guide?: boolean;
  // Set on bed-prep tasks: the task row links to Soil 101 (SoilGuideScreen).
  soilGuide?: boolean;
  // The crop this task is about, when it's about one: the task row shows
  // that crop's photo (icon stays the emoji fallback for anything else).
  crop?: CropKey;
  // Set on the combined "Pick from your garden" task (see mergePickTasks):
  // one short line per crop, shown as bullets under the title.
  lines?: { label: string; text: string }[];
}

/** A generic, unaffiliated Amazon search for an organic fertilizer for
 * the crop a feed task is about — a placeholder "Buy now" destination
 * until real affiliate links and curated per-crop products exist. */
/** The fertilizer to suggest on a crop's own page, for crops that get
 * feeding reminders: same product as their feed task's Buy button. */
export function fertilizerFor(crop: CropKey): { label: string; url: string } | null {
  if (!FEED_INFO[crop]) return null;
  return { label: fertilizerGroup(crop).label, url: fertilizerBuyUrl(crop) };
}

function fertilizerBuyUrl(crop: CropKey): string {
  return amazonUrl(fertilizerGroup(crop));
}

/** The fertilizer for each kind of plant: a chosen product (asin), or a
 * tagged search where none is chosen yet (grapes). */
const FERTILIZER_GROUPS: { crops: CropKey[]; label: string; query: string; asin?: string }[] = [
  { crops: ['lemon', 'lime', 'orange', 'kumquat'], label: 'an organic citrus fertilizer', query: 'organic citrus fertilizer', asin: 'B00YEUROQK' },
  { crops: ['avocado'], label: 'an organic citrus & avocado fertilizer', query: 'organic citrus and avocado fertilizer', asin: 'B00YEUROQK' },
  { crops: ['blueberries'], label: 'an organic fertilizer for acid-loving plants', query: 'organic fertilizer for blueberries and acid loving plants', asin: 'B07DJJSLMF' },
  { crops: ['strawberries', 'raspberries', 'blackberries'], label: 'an organic berry fertilizer', query: 'organic berry fertilizer', asin: 'B07DJJSLMF' },
  { crops: ['grapes'], label: 'a grape vine fertilizer', query: 'organic grape vine fertilizer', asin: 'B0FKSPRS33' },
  { crops: ['apple', 'pear', 'plum', 'peach', 'cherry', 'figs', 'olive', 'pomegranate'], label: 'an organic fruit tree fertilizer', query: 'organic fruit tree fertilizer', asin: 'B00Q71JSSG' },
  { crops: ['tomatoes', 'tomatillos', 'peppers', 'eggplant', 'cucumbers', 'squash', 'zucchini', 'pumpkin', 'watermelon', 'cantaloupe', 'okra'],
    label: 'an organic tomato & vegetable fertilizer', query: 'organic tomato and vegetable fertilizer', asin: 'B07DH6HFBW' },
  { crops: ['corn', 'celery', 'onions', 'greenonions', 'leeks', 'broccoli', 'cauliflower', 'cabbage', 'brusselssprouts', 'kale', 'chard'],
    label: 'organic fish emulsion', query: 'organic fish emulsion fertilizer', asin: 'B0DQ2LNX35' },
];
const DEFAULT_FERTILIZER = { label: 'an organic vegetable fertilizer', query: 'organic vegetable garden fertilizer', asin: 'B08GYJR9VX' };

function fertilizerGroup(crop: CropKey): { label: string; query: string; asin?: string } {
  return FERTILIZER_GROUPS.find((g) => g.crops.includes(crop)) ?? DEFAULT_FERTILIZER;
}


/** One organic way to do each feed task, appended to its note. A lot of
 * people grow their own food partly to know exactly what goes on it, so
 * every feeding tip offers an organic route. Kept to a line per plant
 * type: what suits fruiting crops (a balanced feed) differs from leafy,
 * nitrogen-hungry ones (fish emulsion) and from acid lovers. */
const ORGANIC_FEED_TIP: Partial<Record<CropKey, string>> = (() => {
  const tips: Partial<Record<CropKey, string>> = {};
  const set = (crops: CropKey[], tip: string) => crops.forEach((c) => (tips[c] = tip));
  set(['lemon', 'lime', 'orange', 'kumquat'], 'Organic option: an organic citrus fertilizer.');
  set(['blueberries'], 'Organic ones work too.');
  set(['avocado', 'olive', 'pomegranate', 'apple', 'pear', 'plum', 'peach', 'cherry', 'figs'], 'Organic option: compost around the base, kept off the trunk.');
  set(['raspberries', 'blackberries', 'grapes'], 'Organic option: a couple of inches of compost.');
  set(
    ['strawberries', 'tomatoes', 'tomatillos', 'peppers', 'eggplant', 'cucumbers', 'squash', 'zucchini', 'pumpkin', 'watermelon', 'cantaloupe', 'okra'],
    'Organic option: compost or a fish-and-kelp feed.'
  );
  set(
    ['corn', 'celery', 'onions', 'greenonions', 'leeks', 'broccoli', 'cauliflower', 'cabbage', 'brusselssprouts', 'kale', 'chard'],
    'Organic option: fish emulsion or compost.'
  );
  return tips;
})();

function feedDetail(crop: CropKey, note: string): string {
  const tip = ORGANIC_FEED_TIP[crop];
  return tip ? `${note} ${tip}` : note;
}

/** "YYYY-MM-DD" for `date` on the phone's own calendar (local time zone).
 * This used to be toISOString().slice(0, 10), the UTC date: in the US
 * that's already tomorrow from late afternoon on (5pm in California), so
 * anything keyed on "today" in the evening was filed under the next day. */
export function dateKey(date: Date): string {
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${m}-${d}`;
}

function sameDay(a: Date, b: Date) {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}

/** "25 min" for drip; for hand watering, how much water instead. */
export function waterAmountLabel(profile: GardenProfile, result: ScheduleResult): string {
  return profile.method === 'hand'
    ? formatHandWater(result.gallonsPerSession, profile.units ?? 'imperial')
    : `${result.minutesPerSession} min`;
}

function timeOfDayLabel(t: TimeOfDay): string {
  return t === 'morning and evening' ? 'Morning and evening' : 'Morning';
}

/** The most recent scheduled watering day at or before `today` (today
 * itself if today is one). Looks back at most a week, which is always
 * enough since watering happens at least twice a week — there's never a
 * gap longer than that between scheduled days. */
function mostRecentWateringDay(sessionsPerWeek: number, today: Date): Date {
  const days = wateringDaysOfWeek(sessionsPerWeek);
  const cursor = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  for (let back = 0; back < 7; back++) {
    if (days.includes(cursor.getDay())) return cursor;
    cursor.setDate(cursor.getDate() - 1);
  }
  return today; // unreachable given the "at least twice a week" guarantee above
}

/** The bed crops that actually need watering: ones in the ground. A crop
 * still marked "not planted yet" has nothing to water, so a garden that's
 * all plans gets no "Water the garden" task until something is planted. */
export function plantedBedCrops(profile: GardenProfile, today: Date = new Date()): CropKey[] {
  return bedCrops(profile.crops).filter((c) => effectiveBucket(profile, c, today) !== 'w0');
}

/** Why there's no watering today, for Home's watering card, or null when
 * rain isn't the reason. Only for a garden with something planted. */
export function rainSkipText(profile: GardenProfile, today: Date = new Date()): string | null {
  if (plantedBedCrops(profile, today).length === 0) return null;
  const skip = scheduleFor(profile, today).rainSkip;
  if (!skip) return null;
  const rain = formatRain(skip.inches, profile.units ?? 'imperial');
  if (skip.kind === 'soaked') {
    const when = (skip.withinDays ?? 3) > 3 ? 'this past week' : 'in the last few days';
    const why = profile.sun !== 'full' ? ' Beds without full sun stay wet longer.' : '';
    return `About ${rain} of rain ${when}. The soil is still wet, so skip watering today.${why}`;
  }
  if (skip.kind === 'coming') return `About ${rain} of rain is on the way in the next two days. Let the rain do the watering.`;
  return `About ${rain} of rain this week, which covers what your garden needs.`;
}

function scheduleFor(profile: GardenProfile, today: Date = new Date()): ScheduleResult {
  return computeSchedule({
    crops: plantedBedCrops(profile, today),
    sun: profile.sun,
    bedWidthFt: profile.bedWidthFt,
    bedLengthFt: profile.bedLengthFt,
    method: profile.method,
    lineSpacingIn: profile.lineSpacingIn,
    emitterSpacingIn: profile.emitterSpacingIn,
    emitterGph: profile.emitterGph,
    weather: profile.weather,
  });
}

/** A crop's real bucket, preferring the exact date recorded by "Mark as
 * planted" over the coarse, manually-picked w2/w4/w8 pill. plantedDates is
 * the source of truth once it exists for a crop — every screen that shows
 * a planted crop's stage (Home, My Garden, Plant Detail, the alerts this
 * file generates) should read a crop's bucket through this instead of
 * `profile.plantedWeeks[crop]` directly, so "when they checked planted"
 * actually drives what's shown, not just an initial guess that's never
 * revisited. */
export function effectiveBucket(profile: GardenProfile, crop: CropKey, today: Date = new Date()): PlantedBucket {
  const plantedDate = profile.plantedDates?.[crop];
  if (!plantedDate) return CARE_BUCKET_FOR[profile.plantedWeeks[crop] ?? 'w2'];
  const weeksSince = Math.floor((today.getTime() - new Date(plantedDate).getTime()) / (7 * 86400000));
  if (weeksSince < 4) return 'w2';
  if (weeksSince < 8) return 'w4';
  return 'w8';
}

/** A manual pick of 'm6', 'y1', or 'y2' only ever comes from an explicit
 * long-duration bucket choice — markPlanted always writes 'w2', and
 * PlantedBucket (effectiveBucket's return type) has no way to represent
 * any of the three at all. Before assumedPlantedDateForBucket existed,
 * that never mattered here: a manual pick left plantedDates empty, so
 * effectiveBackdate/plantedAgoLabel below would take their "no tracked
 * date" branch and read the pick straight off plantedWeeks. Now that a
 * pick also synthesizes a plantedDates entry (so feed/succession
 * reminders have something to anchor to), both functions would otherwise
 * see a real date and try to derive a bucket from it — silently
 * collapsing "2+ yrs" to 'w8' the instant it's picked, which is a
 * regression, not a refinement: the whole point of picking 'y2' was to
 * say something effectiveBucket's four buckets can't say. Checking for
 * these three first keeps that pick intact everywhere it's displayed. */
function isLongDurationPick(bucket: PlantedBackdate | undefined): bucket is 'm6' | 'y1' | 'y2' {
  return bucket === 'm6' || bucket === 'y1' || bucket === 'y2';
}

/** The actual backdate a user picked for a crop with no tracked exact
 * date — unlike effectiveBucket, this preserves a long-duration pick
 * ('m6'/'y1'/'y2') instead of collapsing it to 'w8', since it's meant for
 * display (the pill that should read as selected, the label shown when
 * there's no exact date to compute from) rather than for driving care
 * content. */
export function effectiveBackdate(profile: GardenProfile, crop: CropKey, today: Date = new Date()): PlantedBackdate {
  const rawPick = profile.plantedWeeks[crop];
  if (isLongDurationPick(rawPick)) return rawPick;
  const plantedDate = profile.plantedDates?.[crop];
  if (!plantedDate) return rawPick ?? 'w2';
  // A tree keeps aging into the longer picks, so one planted two years ago
  // doesn't show "8+ wks" as selected next to "Planted 2 years ago".
  if (CROP_CATEGORY[crop] === 'tree') {
    const days = (today.getTime() - new Date(plantedDate).getTime()) / 86400000;
    if (days >= 730) return 'y2';
    if (days >= 183) return 'y1';
    if (days >= 90) return 'm6';
  }
  return effectiveBucket(profile, crop, today);
}

/** How long ago a crop with a real plantedDates entry actually went in the
 * ground — "13 days ago", "6 weeks ago", "4 months ago" — instead of the
 * coarse w2/w4/w8 bucket label (BUCKET_LABEL in plantStageContent.ts),
 * which only ever says "1-4 wks ago" for the entire month after planting
 * and never moves within a bucket. Null for a long-duration pick
 * ('m6'/'y1'/'y2', see isLongDurationPick) even though it now has a
 * synthesized plantedDates entry — showing "3 years ago" for a "2+ yrs"
 * pick would read as falsely precise for something the user only ever
 * gestured at. Also null for a crop with no tracked date at all
 * (backdated via a short manual bucket pill, not "Mark as planted
 * today"), since there's no real date to measure from — callers should
 * fall back to the bucket label in either case, same as effectiveBucket
 * does internally. */
export function plantedAgoLabel(profile: GardenProfile, crop: CropKey, today: Date = new Date()): string | null {
  if (isLongDurationPick(profile.plantedWeeks[crop])) return null;
  const plantedDate = profile.plantedDates?.[crop];
  if (!plantedDate) return null;
  const days = Math.max(0, Math.floor((today.getTime() - new Date(plantedDate).getTime()) / 86400000));
  if (days === 0) return 'today';
  if (days === 1) return '1 day ago';
  if (days < 14) return `${days} days ago`;
  if (days < 60) {
    const weeks = Math.floor(days / 7);
    return `${weeks} week${weeks === 1 ? '' : 's'} ago`;
  }
  if (days < 730) {
    const months = Math.floor(days / 30);
    return `${months} month${months === 1 ? '' : 's'} ago`;
  }
  const years = Math.floor(days / 365);
  return `${years} year${years === 1 ? '' : 's'} ago`;
}

/** The full plantedWeeks-shaped map, but with every crop's bucket resolved
 * through effectiveBucket — what getAlerts and friends should actually be
 * fed, instead of the raw stored map, so a date-tracked crop's stage
 * alerts move forward on their own as time passes rather than staying
 * pinned to whatever bucket was picked (or defaulted to) when it was
 * marked planted. */
function resolvedPlantedWeeks(profile: GardenProfile, today: Date): Partial<Record<CropKey, PlantedBucket>> {
  const result: Partial<Record<CropKey, PlantedBucket>> = {};
  for (const crop of profile.crops) {
    if (crop === 'other') continue;
    result[crop] = effectiveBucket(profile, crop, today);
  }
  return result;
}

/** Records today as the real planted date for a crop and moves it out of
 * "not planted yet" — the one-tap alternative to guessing which of the
 * 1-4/4-8/8+ week pills is closest, for the common case of marking
 * something planted the same day it went in the ground. */
export function markPlanted(profile: GardenProfile, crop: CropKey, today: Date = new Date()): GardenProfile {
  return {
    ...profile,
    plantedWeeks: { ...profile.plantedWeeks, [crop]: 'w2' },
    plantedDates: { ...profile.plantedDates, [crop]: today.toISOString() },
  };
}

// Roughly the midpoint of each bucket's range, in weeks — 'w0' has no
// entry since "not planted" has no date to guess at. 'w8' and 'y2' are
// open-ended ranges ("8+ wks", "2+ yrs"), so their number is just a
// reasonable stand-in rather than a real midpoint.
const ASSUMED_WEEKS_AGO: Partial<Record<PlantedBackdate, number>> = {
  w2: 2.5,
  w4: 6,
  w8: 10,
  m6: 19, // ~4.5 months
  y1: 65, // ~15 months
  y2: 156, // ~3 years
};

/** A manual backdate pill only records a fuzzy range ("1-4 wks ago"), not
 * a real date. Without a real date, getSuccessionReminders and
 * getFeedReminders have nothing to anchor their every-N-weeks cycle to and
 * can never fire — which used to mean picking a bucket instead of tapping
 * "Mark as planted today" (the common case) silently opted a crop out of
 * both features forever, even on Pro. This turns a bucket pick into a
 * one-time, stable best guess — the bucket's rough midpoint, counted back
 * from the day it was picked — so those reminders have something to work
 * from. It's deliberately not recomputed later: once stored, it ages
 * forward like any other plantedDates entry, exactly as if "Mark as
 * planted today" had been tapped that many weeks ago. Returns null for
 * 'w0' ("not planted" has no date to guess at), which callers should treat
 * as "clear plantedDates for this crop" the same as before this existed. */
export function assumedPlantedDateForBucket(bucket: PlantedBackdate, pickedOn: Date = new Date()): string | null {
  const weeksAgo = ASSUMED_WEEKS_AGO[bucket];
  if (weeksAgo == null) return null;
  return new Date(pickedOn.getTime() - weeksAgo * 7 * 86400000).toISOString();
}

/** Every planted crop gets a date. A crop added with the default "1-4 wks
 * ago" pick (onboarding pre-selects it, the Edit Crops catalog assumes it)
 * had no date at all unless the pill was tapped, so the season check
 * (seasonFit) had nothing to judge and a zucchini added in November got
 * summer advice. Fills the best-guess date for that pick once; from then
 * on it ages like any other date. Returns the same object when nothing
 * was missing. */
export function withAssumedPlantedDates(profile: GardenProfile, today: Date = new Date()): GardenProfile {
  let plantedDates = profile.plantedDates;
  for (const crop of profile.crops) {
    if (plantedDates?.[crop]) continue;
    const date = assumedPlantedDateForBucket(profile.plantedWeeks?.[crop] ?? 'w2', today);
    if (!date) continue;
    plantedDates = { ...plantedDates, [crop]: date };
  }
  return plantedDates === profile.plantedDates ? profile : { ...profile, plantedDates };
}

interface SuccessionInfo {
  everyWeeks: number;
  note: string;
  /** How many weeks before the estimated first fall frost the LAST round of
   * this crop should still be sown — the true end of its growing season,
   * not an arbitrary cutoff. Short for fast, frost-hardy crops that can be
   * sown right up near frost (radishes, spinach); longer for slow crops or
   * ones frost kills outright with no fall tolerance at all (corn, basil,
   * beans, cucumbers, summer squash), which need real runway to mature —
   * or, for the frost-tender ones, simply to not be killed as seedlings. */
  cutoffWeeksBeforeFrost: number;
}

/** Fast, short-lived crops that are normally sown in repeated rounds for a
 * steady supply rather than once — see each crop's own planting note in
 * plantingGuide.ts, which already says as much. Only meaningful once a
 * crop has a real plantedDates entry: a succession reminder is timed to
 * the week, and a 4-week-wide bucket like "1-4 wks ago" isn't precise
 * enough to say whether 2 weeks have actually passed.
 *
 * Deliberately excludes some fast crops that might look like candidates:
 * peas stop being sowable once summer heat arrives, not near frost, and
 * this file has no way to detect "heat has arrived" — repeating this
 * crop's cadence off a frost date alone would eventually tell someone to
 * sow peas in July. Broccoli, cauliflower, and cabbage are usually grown
 * from nursery seedlings in one spring batch and one fall batch (already
 * covered by plantingGuide.ts's own spring/fall windows) rather than
 * genuinely repeated every few weeks by home gardeners. */
const SUCCESSION_INFO: Partial<Record<CropKey, SuccessionInfo>> = {
  greenonions: { everyWeeks: 3, cutoffWeeksBeforeFrost: 4, note: 'A fresh row every few weeks keeps tender green onions coming instead of one batch that gets tough all at once.' },
  radishes: { everyWeeks: 2, cutoffWeeksBeforeFrost: 4, note: 'So fast (25-30 days) that a fresh round every couple weeks keeps them coming instead of one big batch all at once.' },
  arugula: { everyWeeks: 2, cutoffWeeksBeforeFrost: 4, note: 'It bolts fast once it matures. A little more every couple of weeks keeps fresh leaves coming.' },
  lettuce: { everyWeeks: 2, cutoffWeeksBeforeFrost: 5, note: 'A fresh sowing every couple weeks means new heads are always coming along as older ones finish.' },
  spinach: { everyWeeks: 2, cutoffWeeksBeforeFrost: 3, note: 'Sow a little every couple of weeks for a steady supply.' },
  bokchoy: { everyWeeks: 2, cutoffWeeksBeforeFrost: 5, note: 'Bolts quickly once mature, so a new round every couple weeks keeps a steady supply coming.' },
  turnips: { everyWeeks: 3, cutoffWeeksBeforeFrost: 5, note: 'Fast enough that another sowing every few weeks keeps young, tender roots coming all season.' },
  beets: { everyWeeks: 3, cutoffWeeksBeforeFrost: 6, note: 'Another sowing every few weeks keeps a steady supply of young, tender roots coming.' },
  carrots: { everyWeeks: 3, cutoffWeeksBeforeFrost: 8, note: 'Another sowing every few weeks keeps a continuous supply coming instead of a single big harvest.' },
  cilantro: { everyWeeks: 3, cutoffWeeksBeforeFrost: 5, note: 'Each round flowers before long, so a fresh sowing every few weeks keeps the leaves coming.' },
  dill: { everyWeeks: 3, cutoffWeeksBeforeFrost: 5, note: 'Each round flowers before long, so a fresh sowing every few weeks keeps the leaves coming.' },
  beans: { everyWeeks: 3, cutoffWeeksBeforeFrost: 9, note: 'Bush beans slow down after their first flush, so another sowing every few weeks keeps a steady harvest through the season.' },
  kohlrabi: { everyWeeks: 3, cutoffWeeksBeforeFrost: 6, note: 'Best harvested small before it turns woody, so another round every few weeks keeps young bulbs coming.' },
  corn: { everyWeeks: 2, cutoffWeeksBeforeFrost: 12, note: 'Each planting ripens all at once, so a few smaller plantings spread out the harvest.' },
  basil: { everyWeeks: 4, cutoffWeeksBeforeFrost: 8, note: 'Leaves are best before it flowers, so a fresh round every few weeks keeps them tender.' },
  cucumbers: { everyWeeks: 4, cutoffWeeksBeforeFrost: 10, note: 'Vines slow down after several weeks of picking. A fresh round keeps cucumbers coming.' },
  zucchini: { everyWeeks: 4, cutoffWeeksBeforeFrost: 10, note: 'Borers and mildew often end plants midseason. A fresh round keeps the harvest going.' },
  squash: { everyWeeks: 4, cutoffWeeksBeforeFrost: 10, note: 'Borers and mildew often end plants midseason. A fresh round keeps the harvest going.' },
};

/** The last date another round of a succession crop should still be sown —
 * the true end of its growing season, not an arbitrary number of rounds.
 * Timed off the same anomaly-capped first-fall-frost date the rest of the
 * planting guide uses (see plantingGuide.ts's effectiveFirstFrostMonthDay),
 * so a missing or wildly late measured frost date doesn't push this into
 * winter. Picks whichever year's frost date actually falls after planting,
 * since a crop planted late in the year could otherwise get matched to a
 * frost date that already passed. Null when there's no frost estimate at
 * all to bound the season with. */
function seasonEndForSuccession(plantedDate: Date, frostDates: FrostEstimate | null | undefined, cutoffWeeksBeforeFrost: number): Date | null {
  const monthDay = effectiveFirstFrostMonthDay(frostDates);
  if (!monthDay) return null;
  let frost = parseMonthDay(monthDay, plantedDate.getFullYear());
  if (frost.getTime() < plantedDate.getTime()) {
    frost = parseMonthDay(monthDay, plantedDate.getFullYear() + 1);
  }
  return addWeeks(frost, -cutoffWeeksBeforeFrost);
}

/** Every succession round for a crop, from the first one after planting
 * through the last one that still lands on or before the crop's real
 * season end — not just the next single date. Cycle numbering starts at 1
 * (cycle 0 is the original planting, not a reminder to repeat it) and is
 * stable whichever caller reads it: "is a round due today" or "mark every
 * future date on the calendar while browsing ahead" both need to agree on
 * which cycle number a given date is. */
function successionDueDates(plantedDate: Date, everyWeeks: number, seasonEnd: Date | null): { cycle: number; date: Date }[] {
  if (!seasonEnd) return [];
  const dates: { cycle: number; date: Date }[] = [];
  const cycleDays = everyWeeks * 7;
  for (let cycle = 1; cycle <= 52; cycle++) {
    const date = new Date(plantedDate.getTime() + cycle * cycleDays * 86400000);
    if (date.getTime() > seasonEnd.getTime()) break;
    dates.push({ cycle, date });
  }
  return dates;
}

/** Any crop with succession data, a real plantedDates entry, and enough
 * elapsed time for another round to be due — Pro, matching the rest of
 * this file's crop-guidance alerts. Bounded by the crop's real, coordinate-
 * based season end (seasonEndForSuccession): once today is past that, the
 * crop's growing season is over and no further rounds are suggested. The
 * task id is scoped to which succession "cycle" it is (weeks since
 * planting ÷ the crop's interval), so it's stable and checkable for that
 * whole cycle and rolls to a fresh, unchecked task once the next one comes
 * due — the same pattern the watering task already uses. */
export function getSuccessionReminders(profile: GardenProfile, today: Date = new Date()): DailyTask[] {
  const tasks: DailyTask[] = [];
  for (const crop of profile.crops) {
    if (crop === 'other') continue;
    const info = SUCCESSION_INFO[crop];
    const plantedDate = profile.plantedDates?.[crop];
    if (!info || !plantedDate) continue;
    const planted = new Date(plantedDate);
    const daysSince = Math.floor((today.getTime() - planted.getTime()) / 86400000);
    if (daysSince < 0) continue;
    const seasonEnd = seasonEndForSuccession(planted, profile.frostDates, info.cutoffWeeksBeforeFrost);
    if (!seasonEnd || today.getTime() > seasonEnd.getTime()) continue;
    const weeksSince = Math.floor(daysSince / 7);
    const cycle = Math.floor(weeksSince / info.everyWeeks);
    if (cycle < 1) continue;
    tasks.push({
      id: `succession-${crop}-${cycle}`,
      icon: cropIcon(crop),
      crop: crop,
      iconBg: cropIconBg(crop),
      title: `Sow more ${cropInSentence(crop)}`,
      detail: info.note,
      category: 'tend',
    });
  }
  return tasks;
}

interface FeedInfo {
  everyWeeks: number;
  note: string;
  /** True for a perennial (a tree, cane fruit, or other multi-year plant)
   * that gets fed on this cadence every growing season for as long as it's
   * established, rather than just through the one season it was planted
   * in. Its feeding window is recomputed fresh for whichever year is
   * actually relevant (see perennialFeedWindow) instead of being anchored
   * once to plantedDate the way an annual's is — an annual only needs one
   * season's worth of dates because a real replanting next year gets its
   * own fresh plantedDates entry, but a fruit tree doesn't get "replanted"
   * each spring, so nothing would otherwise trigger a second season. */
  perennial: boolean;
  /** Weeks after planting (annuals) or after that year's last spring frost
   * (perennials) that feeding starts — annuals wait for roots/flowering to
   * begin before their first feed; perennials wait for new growth to
   * resume after their most recent dormancy. */
  startWeeks: number;
  /** Weeks before the estimated first fall frost that feeding should stop,
   * so a late feeding doesn't push tender new growth into an early frost
   * (worse for frost-tender trees than for a cold-hardy vegetable, hence
   * the wide range below). */
  cutoffWeeksBeforeFrost: number;
}

/** Which crops get a recurring "fertilize" reminder, and on what cadence —
 * genuinely established, repeated-through-the-season feeding, not routine
 * care copy. Deliberately excludes plenty of crops that might look like
 * candidates:
 *  - Root vegetables (carrots, beets, radishes, turnips, rutabaga,
 *    kohlrabi, sweet potatoes) do best with minimal nitrogen — heavy
 *    feeding grows lush tops at the expense of the root.
 *  - Peas and beans fix their own nitrogen from the air; feeding them,
 *    especially with nitrogen, typically means fewer pods, not more.
 *  - Herbs (basil, cilantro, parsley, mint, rosemary, thyme, oregano,
 *    dill, chives, sage) are more flavorful grown a little lean — the
 *    standard advice is to go light on fertilizer, not feed on a schedule.
 *  - Fast salad greens (lettuce, spinach, arugula, bok choy) are usually
 *    harvested out before a second feeding would even matter.
 *  - Garlic, asparagus, and rhubarb get one or two feedings a year as
 *    growth resumes, not a repeated multi-week cadence.
 *  - Raspberries, blackberries, and grapes do best on one light spring
 *    feeding; overfeeding (especially grapes) pushes leafy growth at the
 *    expense of fruit.
 *  - Peach and cherry trees are typically fed once in early spring before
 *    bud break, occasionally a second light feeding if growth is weak —
 *    not a recurring multi-week cadence like citrus.
 *  - Figs are famously light feeders — overfeeding is a common cause of
 *    lots of leaves and little fruit, sometimes even split bark.
 *  - Most annual flowers (marigold, zinnia, sunflower, cosmos,
 *    nasturtium, pansy) bloom better in leaner soil; heavy fertilizing
 *    grows foliage instead of flowers. Dahlias are the one exception here
 *    — their heavy bloom production genuinely benefits from feeding. */
const FEED_INFO: Partial<Record<CropKey, FeedInfo>> = {
  // Citrus and other container fruit trees — the case that prompted this:
  // regular feeding through the growing season is standard practice,
  // unlike most of what's in this table.
  lemon: { everyWeeks: 4, startWeeks: 1, cutoffWeeksBeforeFrost: 6, perennial: true, note: 'Use a citrus fertilizer. If yours is slow-release, feed every three months instead of monthly.' },
  lime: { everyWeeks: 4, startWeeks: 1, cutoffWeeksBeforeFrost: 6, perennial: true, note: 'Use a citrus fertilizer. If yours is slow-release, feed every three months instead of monthly.' },
  orange: { everyWeeks: 4, startWeeks: 1, cutoffWeeksBeforeFrost: 6, perennial: true, note: 'Use a citrus fertilizer. If yours is slow-release, feed every three months instead of monthly.' },
  kumquat: { everyWeeks: 4, startWeeks: 1, cutoffWeeksBeforeFrost: 6, perennial: true, note: 'Use a citrus fertilizer. If yours is slow-release, feed every three months instead of monthly.' },
  avocado: { everyWeeks: 5, startWeeks: 2, cutoffWeeksBeforeFrost: 6, perennial: true, note: 'Use a citrus and avocado fertilizer, then water deeply.' },
  olive: { everyWeeks: 10, startWeeks: 1, cutoffWeeksBeforeFrost: 8, perennial: true, note: 'Go light. Too much food gives you leaves, not olives.' },
  pomegranate: { everyWeeks: 9, startWeeks: 1, cutoffWeeksBeforeFrost: 7, perennial: true, note: 'Go light. Too much food gives you leaves, not fruit.' },
  blueberries: { everyWeeks: 8, startWeeks: 1, cutoffWeeksBeforeFrost: 8, perennial: true, note: 'Use a fertilizer for acid-loving plants, the kind made for azaleas. Regular fertilizer can harm them.' },
  strawberries: { everyWeeks: 7, startWeeks: 1, cutoffWeeksBeforeFrost: 8, perennial: true, note: 'A light feeding now and then works better than one big one.' },
  // Heavy-feeding annual vegetables — fed on a recurring cadence once
  // they're actively growing, not just once at planting.
  tomatoes: { everyWeeks: 4, startWeeks: 5, cutoffWeeksBeforeFrost: 8, perennial: false, note: 'Use a tomato fertilizer, low in nitrogen. Too much nitrogen gives you leaves, not fruit.' },
  peppers: { everyWeeks: 5, startWeeks: 5, cutoffWeeksBeforeFrost: 8, perennial: false, note: 'Use a low-nitrogen fertilizer. Too much nitrogen gives you leaves, not fruit.' },
  tomatillos: { everyWeeks: 4, startWeeks: 5, cutoffWeeksBeforeFrost: 8, perennial: false, note: 'Use a tomato fertilizer, low in nitrogen. Too much nitrogen gives you leaves, not fruit.' },
  eggplant: { everyWeeks: 5, startWeeks: 5, cutoffWeeksBeforeFrost: 8, perennial: false, note: 'Use a low-nitrogen fertilizer. Too much nitrogen gives you leaves, not fruit.' },
  cucumbers: { everyWeeks: 4, startWeeks: 3, cutoffWeeksBeforeFrost: 6, perennial: false, note: 'A heavy feeder once vining starts: feed every 3-4 weeks to keep production going.' },
  squash: { everyWeeks: 4, startWeeks: 3, cutoffWeeksBeforeFrost: 6, perennial: false, note: 'A heavy feeder once vining starts: feed every 3-4 weeks to keep production going.' },
  zucchini: { everyWeeks: 4, startWeeks: 3, cutoffWeeksBeforeFrost: 6, perennial: false, note: 'A heavy feeder once vining starts: feed every 3-4 weeks to keep production going.' },
  pumpkin: { everyWeeks: 5, startWeeks: 4, cutoffWeeksBeforeFrost: 10, perennial: false, note: 'A heavy feeder with a long season ahead of it: feed every 4-5 weeks to support the large fruit it is building toward.' },
  watermelon: { everyWeeks: 5, startWeeks: 4, cutoffWeeksBeforeFrost: 8, perennial: false, note: 'A heavy feeder: feed every 4-5 weeks once vines are actively growing.' },
  cantaloupe: { everyWeeks: 5, startWeeks: 4, cutoffWeeksBeforeFrost: 8, perennial: false, note: 'A heavy feeder: feed every 4-5 weeks once vines are actively growing.' },
  corn: { everyWeeks: 4, startWeeks: 3, cutoffWeeksBeforeFrost: 8, perennial: false, note: 'Corn is hungry. Feed it when knee-high, and again as the tassels form.' },
  okra: { everyWeeks: 5, startWeeks: 4, cutoffWeeksBeforeFrost: 6, perennial: false, note: 'Feed every 4-5 weeks through its long, hot growing season to keep pods coming.' },
  celery: { everyWeeks: 4, startWeeks: 3, cutoffWeeksBeforeFrost: 6, perennial: false, note: 'A heavy feeder: consistent feeding every 3-4 weeks supports the stalk growth it needs.' },
  onions: { everyWeeks: 3, startWeeks: 2, cutoffWeeksBeforeFrost: 8, perennial: false, note: 'Use a nitrogen-rich fertilizer while the bulbs form, then stop. Feeding late hurts storage.' },
  leeks: { everyWeeks: 4, startWeeks: 3, cutoffWeeksBeforeFrost: 6, perennial: false, note: 'A steady feeder: feed every 3-4 weeks to support the long shaft it is building.' },
  broccoli: { everyWeeks: 4, startWeeks: 3, cutoffWeeksBeforeFrost: 6, perennial: false, note: 'A heavy nitrogen feeder: feed every 3-4 weeks for a fuller head.' },
  cauliflower: { everyWeeks: 4, startWeeks: 3, cutoffWeeksBeforeFrost: 6, perennial: false, note: 'A heavy nitrogen feeder: feed every 3-4 weeks for steady, unchecked growth.' },
  cabbage: { everyWeeks: 4, startWeeks: 3, cutoffWeeksBeforeFrost: 6, perennial: false, note: 'A heavy nitrogen feeder: feed every 3-4 weeks for a fuller head.' },
  brusselssprouts: { everyWeeks: 4, startWeeks: 3, cutoffWeeksBeforeFrost: 8, perennial: false, note: 'A heavy nitrogen feeder over its long season: feed every 3-4 weeks.' },
  kale: { everyWeeks: 5, startWeeks: 4, cutoffWeeksBeforeFrost: 5, perennial: false, note: 'A long, cut-and-come-again harvest benefits from feeding every 4-5 weeks to keep new leaves coming.' },
  chard: { everyWeeks: 5, startWeeks: 4, cutoffWeeksBeforeFrost: 5, perennial: false, note: 'A long, cut-and-come-again harvest benefits from feeding every 4-5 weeks to keep new leaves coming.' },
  // Fruit trees, cane berries, and grapes: one feeding a year, in early
  // spring as buds swell, which is all most of them want. More pushes
  // leaves over fruit. (everyWeeks 52 means a single round per season.)
  apple: { everyWeeks: 52, startWeeks: -3, cutoffWeeksBeforeFrost: 0, perennial: true, note: 'Once a year, as the buds swell. Use fruit tree fertilizer, spread out to the edge of the branches.' },
  pear: { everyWeeks: 52, startWeeks: -3, cutoffWeeksBeforeFrost: 0, perennial: true, note: 'Once a year, as the buds swell. Go light: too much nitrogen invites disease.' },
  plum: { everyWeeks: 52, startWeeks: -3, cutoffWeeksBeforeFrost: 0, perennial: true, note: 'Once a year, as the buds swell, with a fruit tree fertilizer.' },
  peach: { everyWeeks: 52, startWeeks: -3, cutoffWeeksBeforeFrost: 0, perennial: true, note: 'Once a year, before the buds open, with a fruit tree fertilizer.' },
  cherry: { everyWeeks: 52, startWeeks: -3, cutoffWeeksBeforeFrost: 0, perennial: true, note: 'Once a year, before the buds open, with a fruit tree fertilizer.' },
  figs: { everyWeeks: 52, startWeeks: 2, cutoffWeeksBeforeFrost: 0, perennial: true, note: 'Figs need little feeding: once in spring as new leaves appear is plenty. More gives you leaves instead of figs.' },
  raspberries: { everyWeeks: 52, startWeeks: -2, cutoffWeeksBeforeFrost: 0, perennial: true, note: 'Feed once in early spring as new canes start to grow, with a berry fertilizer or compost worked in around the plants.' },
  blackberries: { everyWeeks: 52, startWeeks: -2, cutoffWeeksBeforeFrost: 0, perennial: true, note: 'Feed once in early spring as new canes start to grow, with a berry fertilizer or compost worked in around the plants.' },
  grapes: { everyWeeks: 52, startWeeks: 0, cutoffWeeksBeforeFrost: 0, perennial: true, note: 'Grapes need only a light feeding once in spring as buds break. Heavy feeding grows vines instead of grapes.' },
  dahlias: { everyWeeks: 4, startWeeks: 3, cutoffWeeksBeforeFrost: 8, perennial: false, note: 'Use a low-nitrogen bloom fertilizer for more flowers and fewer leaves.' },
};

/** A perennial crop's real fertilizing window for one specific year, timed
 * off the user's own coordinate-based frost estimates — start a set number
 * of weeks after that year's last spring frost (or, in the establishment
 * year, not before the tree was actually planted), end a set number of
 * weeks before that year's first fall frost. Unlike an annual's single
 * season (seasonEndForSuccession), this gets recomputed for whichever
 * year is actually relevant, since the same window recurs every year the
 * plant is established. Null when there's no frost estimate to bound it
 * with, or when the resulting window is empty (planted after that year's
 * window already closed). */
function perennialFeedWindow(
  year: number,
  plantedDate: Date,
  frostDates: FrostEstimate | null | undefined,
  info: FeedInfo
): { start: Date; end: Date } | null {
  if (!frostDates?.lastFrostMonthDay) return null;
  const fallMonthDay = effectiveFirstFrostMonthDay(frostDates);
  if (!fallMonthDay) return null;
  const springStart = addWeeks(parseMonthDay(frostDates.lastFrostMonthDay, year), info.startWeeks);
  let fallFrost = parseMonthDay(fallMonthDay, year);
  if (fallFrost.getTime() < springStart.getTime()) {
    fallFrost = parseMonthDay(fallMonthDay, year + 1);
  }
  const end = addWeeks(fallFrost, -info.cutoffWeeksBeforeFrost);
  // A once-a-year spring feeding skips the year the plant goes in: a
  // newly planted tree shouldn't be fed until its roots settle.
  if (info.everyWeeks >= 52 && plantedDate.getTime() > springStart.getTime()) return null;
  const start = plantedDate.getTime() > springStart.getTime() ? plantedDate : springStart;
  if (start.getTime() > end.getTime()) return null;
  return { start, end };
}

/** The feeding windows for a crop around `today`: an annual's one season
 * (anchored to its planted date), or a perennial's window for last year,
 * this year and next year (recomputed each year from frost dates). */
function feedWindows(profile: GardenProfile, info: FeedInfo, planted: Date, today: Date): { start: Date; end: Date }[] {
  if (info.perennial) {
    const y = today.getFullYear();
    return [y - 1, y, y + 1]
      .map((year) => perennialFeedWindow(year, planted, profile.frostDates, info))
      .filter((w): w is { start: Date; end: Date } => !!w);
  }
  const end = seasonEndForSuccession(planted, profile.frostDates, info.cutoffWeeksBeforeFrost);
  return end ? [{ start: addWeeks(planted, info.startWeeks), end }] : [];
}

function startOfDay(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

/** When this crop was last fed, from its checked-off feeding tasks
 * (ignoring anything stamped after `today`). */
function lastFeeding(profile: GardenProfile, crop: CropKey, today: Date): { at: Date; id: string } | null {
  const endOfToday = startOfDay(today).getTime() + 86400000;
  let best: { at: Date; id: string } | null = null;
  for (const [id, iso] of Object.entries(profile.taskCompletions ?? {})) {
    if (!id.startsWith(`feed-${crop}-`)) continue;
    const at = new Date(iso);
    if (at.getTime() >= endOfToday) continue;
    if (!best || at.getTime() > best.at.getTime()) best = { at, id };
  }
  return best;
}

/** How long a missed feeding keeps showing on Home before it counts as
 * skipped and the schedule moves on. */
const FEED_GRACE_WEEKS = 4;

/** This crop's feeding dates from `today` on: first the one due now (it
 * may be overdue, if it hasn't been checked off yet), then the ones after
 * it. Each round counts from the last time it was actually fed, so
 * checking one off late pushes the next one back to match. Rounds stay
 * inside the feeding window (nothing too close to the first fall frost);
 * a perennial picks up again in next year's window. */
function feedDueDates(profile: GardenProfile, crop: CropKey, info: FeedInfo, planted: Date, today: Date): Date[] {
  const todayStart = startOfDay(today);
  const every = info.everyWeeks;
  let anchor = lastFeeding(profile, crop, today)?.at ?? null;
  const out: Date[] = [];
  for (const w of feedWindows(profile, info, planted, today)) {
    if (w.end.getTime() < todayStart.getTime()) continue;
    const afterLast = anchor ? addWeeks(startOfDay(anchor), every) : null;
    let d = afterLast && afterLast.getTime() > w.start.getTime() ? afterLast : w.start;
    while (d.getTime() <= w.end.getTime() && out.length < 40) {
      if (d.getTime() < todayStart.getTime()) {
        // Missed for longer than the grace period: that round counts as
        // skipped, and the schedule moves on to the next one.
        if (addWeeks(d, Math.min(every, FEED_GRACE_WEEKS)).getTime() < todayStart.getTime()) {
          d = addWeeks(d, every);
          continue;
        }
        // Due now. Later rounds count on from today, as if it's done today.
        out.push(d);
        anchor = todayStart;
        d = addWeeks(todayStart, every);
        continue;
      }
      out.push(d);
      anchor = d;
      d = addWeeks(d, every);
    }
  }
  return out;
}

/** Whether an established perennial is in its off-season (a blueberry in
 * December): outside every feeding window, so its year-round care text
 * ("Feed with...") doesn't apply and there's nothing to go and do. Home
 * doesn't feature it as a job then (TestFlight note 2026-12-04: "Go check
 * on the blueberries" over "no fertilizer until spring"). */
export function isRestingPerennial(profile: GardenProfile, crop: CropKey, today: Date = new Date()): boolean {
  const info = FEED_INFO[crop];
  if (!info?.perennial || effectiveBucket(profile, crop, today) !== 'w8') return false;
  // Established, so judged on the season alone, not on its planting date
  // (which isn't known when "planted when" was picked from the pills).
  const windows = feedWindows(profile, info, new Date(today.getFullYear() - 3, 0, 1), today);
  if (windows.length === 0) return false;
  const t = startOfDay(today).getTime();
  return !windows.some((w) => w.start.getTime() <= t && t <= w.end.getTime());
}

/** When this crop's next feeding is due (today or earlier means it's on
 * Home now), or null when it isn't fed or has no date yet. Shown on the
 * plant page, so "we'll remind you" says when: out of season (a blueberry
 * in November) the answer is next spring, not "missing". */
export function nextFeeding(profile: GardenProfile, crop: CropKey, today: Date = new Date()): Date | null {
  const info = FEED_INFO[crop];
  const plantedDateStr = profile.plantedDates?.[crop];
  if (!info || !plantedDateStr) return null;
  return feedDueDates(profile, crop, info, new Date(plantedDateStr), today)[0] ?? null;
}

/** "Fertilize X" tasks for `date`. On today (Home): the feeding that's due,
 * staying put until it's checked off (or a few weeks past due), or the one
 * already checked off today. On a later date (Calendar): the feedings
 * expected that day, counted from the last real one. On an earlier date:
 * the feedings actually checked off that day. Pro, like the other care
 * reminders. Ids carry the due date, so each round is its own task. */
export function getFeedReminders(profile: GardenProfile, date: Date, today: Date = date): DailyTask[] {
  const tasks: DailyTask[] = [];
  const todayStart = startOfDay(today).getTime();
  const dayStart = startOfDay(date).getTime();
  for (const crop of profile.crops) {
    if (crop === 'other') continue;
    const info = FEED_INFO[crop];
    const plantedDateStr = profile.plantedDates?.[crop];
    if (!info || !plantedDateStr) continue;
    const planted = new Date(plantedDateStr);
    const task = (id: string): DailyTask => ({
      id,
      icon: cropIcon(crop),
      crop: crop,
      iconBg: cropIconBg(crop),
      title: `Fertilize ${cropInSentence(crop)}`,
      detail: feedDetail(crop, info.note),
      category: 'feed',
      buyUrl: fertilizerBuyUrl(crop),
    });

    if (dayStart < todayStart) {
      for (const [id, iso] of Object.entries(profile.taskCompletions ?? {})) {
        if (id.startsWith(`feed-${crop}-`) && sameDay(new Date(iso), date)) tasks.push(task(id));
      }
      continue;
    }
    const due = feedDueDates(profile, crop, info, planted, today);
    if (dayStart === todayStart) {
      const last = lastFeeding(profile, crop, today);
      if (last && sameDay(last.at, today)) {
        tasks.push(task(last.id));
      } else if (due[0] && due[0].getTime() < todayStart + 86400000) {
        tasks.push(task(`feed-${crop}-${dateKey(due[0])}`));
      }
      continue;
    }
    const d = due.find((x) => x.getTime() > todayStart && sameDay(x, date));
    if (d) tasks.push(task(`feed-${crop}-${dateKey(d)}`));
  }
  return tasks;
}

/** Fruit birds go for, and roughly when (weeks after the last spring
 * frost) to get netting on: before the fruit colors up, since birds
 * usually beat you to it the day before it's ready. Rough by design:
 * a reminder to be ready, not a ripeness prediction. */
const NET_WEEKS_AFTER_FROST: Partial<Record<CropKey, number>> = {
  strawberries: 5, cherry: 8, blueberries: 11, raspberries: 13, blackberries: 15, grapes: 17, figs: 19,
};

/** "Net your … against birds", once a season, Pro like the other care
 * reminders, for a planted crop on the list above. */
export function getNettingReminders(profile: GardenProfile, date: Date): DailyTask[] {
  if (!profile.frostDates?.lastFrostMonthDay) return [];
  const tasks: DailyTask[] = [];
  for (const crop of profile.crops) {
    if (crop === 'other') continue;
    const weeks = NET_WEEKS_AFTER_FROST[crop];
    if (weeks == null || effectiveBucket(profile, crop, date) === 'w0') continue;
    const due = addWeeks(parseMonthDay(profile.frostDates.lastFrostMonthDay, date.getFullYear()), weeks);
    if (!sameDay(due, date)) continue;
    tasks.push({
      id: `net-${crop}-${date.getFullYear()}`,
      icon: cropIcon(crop),
      crop: crop,
      iconBg: cropIconBg(crop),
      title: `Net your ${cropInSentence(crop)} against birds`,
      detail: 'Drape netting over the plants before the fruit colors up, and pin the edges down.',
      category: 'tend',
      buyUrl: amazonProductUrl('B0BZ7TNY6Q'), // RIFNY fine-mesh garden netting
    });
  }
  return tasks;
}

interface TreeWaterInfo {
  everyDays: number;
  /** Which day in the cycle this crop's check lands on (0-based), so
   * several trees on the same cadence don't all land on the same day —
   * arbitrary but fixed per crop, same purpose as succession/feed's
   * per-crop cadence numbers. */
  offset: number;
  note: string;
}

/** How often to check a container tree's — or perennial bush's — soil,
 * separate from the bed's own watering task (see bedCrops in cropMeta.ts
 * for why this whole category is excluded from that calculation
 * entirely). Deliberately not tied to an
 * exact plantedDates entry the way succession/feed reminders are — this
 * only needs to know the tree is actually planted (effectiveBucket !==
 * 'w0'), not precisely when, so it works the same whether that was set
 * with "Mark as planted today" or a backdated pill. Evergreens (citrus,
 * avocado, olive) are checked all year; trees that drop their leaves skip
 * their dormant months (see isDormantTree).
 *
 * Cadence is a reasonable default, not a promise about any specific pot,
 * soil mix, or climate — the honest signal is "check if the top couple
 * inches of soil are dry," which every note below says explicitly, same
 * as the per-bucket care copy already does for these crops. */
const TREE_WATER_INFO: Partial<Record<CropKey, TreeWaterInfo>> = {
  lemon: { everyDays: 3, offset: 0, note: 'Citrus dries out faster than a garden bed, especially in a pot. Check the top couple of inches of soil and water deeply if it\'s dry.' },
  lime: { everyDays: 3, offset: 1, note: 'Citrus dries out faster than a garden bed, especially in a pot. Check the top couple of inches of soil and water deeply if it\'s dry.' },
  orange: { everyDays: 3, offset: 2, note: 'Citrus dries out faster than a garden bed, especially in a pot. Check the top couple of inches of soil and water deeply if it\'s dry.' },
  kumquat: { everyDays: 3, offset: 0, note: 'Citrus dries out faster than a garden bed, especially in a pot. Check the top couple of inches of soil and water deeply if it\'s dry.' },
  avocado: { everyDays: 3, offset: 1, note: 'Avocado has shallow roots that dislike drying out but rot in soggy soil. Check the top couple of inches of soil and water deeply if it\'s dry.' },
  olive: { everyDays: 5, offset: 0, note: 'Olives handle dry spells once established and rot if kept too wet. Let the soil dry out a bit between waterings.' },
  pomegranate: { everyDays: 5, offset: 2, note: 'Fairly drought-tolerant once established. Check the top couple of inches of soil and water deeply if it\'s dry.' },
  figs: { everyDays: 4, offset: 0, note: 'Figs handle some drying out once established, but a fig in a pot needs water more often. Check the top couple of inches of soil and water deeply if it\'s dry.' },
  peach: { everyDays: 4, offset: 1, note: 'Peaches like steady moisture, especially while fruit is growing, but not soggy soil. Check the top couple of inches of soil and water deeply if it\'s dry.' },
  apple: { everyDays: 5, offset: 0, note: 'Apple trees do best with a deep soak now and then rather than frequent light watering. Check the top couple of inches of soil and water deeply if it\'s dry.' },
  pear: { everyDays: 5, offset: 2, note: 'Pear trees do best with a deep soak now and then rather than frequent light watering. Check the top couple of inches of soil and water deeply if it\'s dry.' },
  plum: { everyDays: 4, offset: 3, note: 'Plums like steady moisture, especially while fruit is growing, but not soggy soil. Check the top couple of inches of soil and water deeply if it\'s dry.' },
  cherry: { everyDays: 4, offset: 2, note: 'Cherries like steady moisture, especially while fruit is growing, but not soggy soil. Check the top couple of inches of soil and water deeply if it\'s dry.' },
  blueberries: { everyDays: 3, offset: 2, note: 'Blueberries have shallow roots, so they dry out faster than most plants. Check the top couple of inches of soil and water deeply if it\'s dry.' },
  raspberries: { everyDays: 4, offset: 3, note: 'Raspberries like steady moisture, especially while fruiting. Check the top couple of inches of soil and water deeply if it\'s dry.' },
};

/** Trees and bushes that drop their leaves for winter. A bare tree uses
 * almost no water, so it gets no watering reminders while dormant
 * (TestFlight note 2026-12-11: "Water peach tree... especially while fruit
 * is growing" on a bare tree in December). Citrus, avocado and olive keep
 * their leaves, so their reminders run all year. */
const DECIDUOUS = new Set<CropKey>(['peach', 'apple', 'pear', 'plum', 'cherry', 'figs', 'pomegranate', 'blueberries', 'raspberries']);

/** Days into the "season year", counted from midsummer, so a winter that
 * spans New Year is one unbroken stretch. "MM-DD" in, 0 to 364 out. */
function seasonDay(monthDay: string, northern: boolean): number {
  const [m, d] = monthDay.split('-').map(Number);
  const day = Math.round((Date.UTC(2001, m - 1, d) - Date.UTC(2001, 0, 1)) / 86400000);
  const pivot = northern ? 181 : 0; // July 1 in the north, January 1 in the south
  return (day - pivot + 365) % 365;
}

/** Whether a leaf-dropping tree is dormant on `date`: from the first fall
 * frost (or mid-November, whichever comes first, since leaves often drop
 * before a mild climate's first frost) until the last spring frost (but
 * never before mid-February, when buds start to wake). Flipped six months
 * in the southern hemisphere. */
export function isDormantTree(profile: GardenProfile, crop: CropKey, date: Date): boolean {
  if (!DECIDUOUS.has(crop)) return false;
  const frost = profile.frostDates;
  const northern = frost ? frost.isNorthernHemisphere : (profile.location?.lat ?? 1) >= 0;
  const md = (m: number, d: number) => `${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  const today = seasonDay(md(date.getMonth() + 1, date.getDate()), northern);
  const lateFall = seasonDay(northern ? '11-15' : '05-15', northern);
  const budWake = seasonDay(northern ? '02-15' : '08-15', northern);
  const start = frost?.firstFrostMonthDay ? Math.min(seasonDay(frost.firstFrostMonthDay, northern), lateFall) : lateFall;
  const end = frost?.lastFrostMonthDay ? Math.max(seasonDay(frost.lastFrostMonthDay, northern), budWake) : budWake;
  return today >= start && today <= end;
}

function isTreeWaterDay(info: TreeWaterInfo, date: Date): boolean {
  // Counted on the phone's own calendar: dividing the raw timestamp counts
  // UTC days, which roll over mid-afternoon or evening in the Americas (and
  // before dawn east of UTC), so the cadence slid a day depending on time.
  const daysSinceEpoch = Math.round(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86400000);
  return ((daysSinceEpoch - info.offset) % info.everyDays + info.everyDays) % info.everyDays === 0;
}

/** Any planted tree crop due for a water check on `date`. Free, like the
 * bed's own watering task: this is a tree's equivalent of "water the
 * garden", and the free plan is any 4 crops, trees included. It used to be
 * Pro-only, so a free garden of just a lime tree had no tasks at all, on
 * Home or the Calendar. Works identically whether `date` is today or
 * a day being browsed ahead on the Calendar, since the cadence is a fixed
 * calendar pattern rather than something anchored to a specific planting
 * date. */
export function getTreeWateringReminders(profile: GardenProfile, date: Date): DailyTask[] {
  const tasks: DailyTask[] = [];
  for (const crop of profile.crops) {
    if (crop === 'other') continue;
    const info = TREE_WATER_INFO[crop];
    if (!info) continue;
    if (effectiveBucket(profile, crop, date) === 'w0') continue;
    if (isDormantTree(profile, crop, date)) continue;
    if (!isTreeWaterDay(info, date)) continue;
    tasks.push({
      id: `treewater-${crop}-${dateKey(date)}`,
      icon: cropIcon(crop),
      crop: crop,
      iconBg: cropIconBg(crop),
      title: `Water ${cropInSentence(crop)}`,
      detail: info.note,
      category: 'tend',
    });
  }
  return tasks;
}

// Crops where saving your own seed isn't really how home gardeners
// propagate them, so a "collect seeds" reminder would be bad advice rather
// than a nice-to-have:
//  - Root and tuber crops (carrots, beets, radishes, turnips, rutabaga,
//    kohlrabi, sweet potatoes, potatoes) are harvested for the root/tuber
//    itself — saving seed means leaving one in the ground an extra year to
//    bolt, not a normal extension of picking it.
//  - Alliums (onions, garlic, leeks) are almost always replanted from sets
//    or cloves at home, not grown from seed.
//  - Perennials propagated by division or runners (asparagus, rhubarb,
//    strawberries, blueberries, raspberries, blackberries, grapes) aren't
//    typically seed-grown either.
//  - Trees are usually grafted — a seed-grown citrus or stone fruit often
//    doesn't come true to the parent and can take years to fruit at all.
const SEED_SAVE_EXCLUDED = new Set<CropKey>([
  'carrots', 'beets', 'radishes', 'turnips', 'rutabaga', 'kohlrabi', 'sweetpotatoes', 'potatoes',
  'onions', 'garlic', 'leeks',
  'asparagus', 'rhubarb', 'strawberries', 'blueberries', 'raspberries', 'blackberries', 'grapes',
  'figs', 'lemon', 'lime', 'orange', 'kumquat', 'olive', 'avocado', 'pomegranate', 'peach', 'cherry',
  'apple', 'pear', 'plum', 'greenonions',
]);

// A window, not a single precise day — seed drying time genuinely varies,
// so this is deliberately fuzzy the same way harvestWindowsFor's estimate
// is. The single checkable task below still fires on one specific day (the
// window's midpoint), the same asymmetry getAlerts/harvestWindowsFor has:
// Home needs one concrete day to make something actionable, but Calendar's
// forward-browsing view is better served by a range when browsing ahead of
// time, not a single date presented as more certain than it really is.
const SEED_COLLECTION_WINDOW_START_WEEKS = 2;
const SEED_COLLECTION_WINDOW_END_WEEKS = 4;
const SEED_COLLECTION_WEEKS_AFTER =
  (SEED_COLLECTION_WINDOW_START_WEEKS + SEED_COLLECTION_WINDOW_END_WEEKS) / 2;

/** A one-time reminder to collect seeds, a few weeks after a harvest
 * logged with isFinalHarvest — Pro, same gating as the other recurring
 * reminders. Anchored to the harvest entry's own id rather than
 * crop+cycle (there's exactly one of these per final harvest, not a
 * repeating cadence), so logging a second final harvest for the same crop
 * next season gets its own separate reminder instead of colliding with
 * last year's. */
export function getSeedCollectionReminders(profile: GardenProfile, date: Date): DailyTask[] {
  const tasks: DailyTask[] = [];
  for (const h of profile.harvests ?? []) {
    if (!h.isFinalHarvest || h.crop === 'other' || SEED_SAVE_EXCLUDED.has(h.crop)) continue;
    const dueDate = addWeeks(new Date(h.dateISO), SEED_COLLECTION_WEEKS_AFTER);
    if (!sameDay(dueDate, date)) continue;
    tasks.push({
      id: `seeds-${h.id}`,
      icon: cropIcon(h.crop),
      crop: h.crop,
      iconBg: cropIconBg(h.crop),
      title: `Collect seeds from ${cropInSentence(h.crop)}`,
      detail: 'Let seed pods or fruit dry fully before collecting, then store them somewhere cool and dry for next season.',
      category: 'seed',
    });
  }
  return tasks;
}

export interface HarvestWindow {
  crop: CropKey;
  start: Date;
  end: Date;
}

/** Weeks past the first fall frost that a cold-hardy crop keeps giving a
 * harvest. Leafy greens and brassicas planted for fall don't stop on a
 * schedule: cool weather is what they like, and arugula, spinach, and
 * kale (which even sweetens after frost) keep producing until hard freezes
 * set in. A planted-date window alone ended arugula's harvest in early
 * November, when it really goes on into December. */
const FROST_HARDY_HARVEST_WEEKS: Partial<Record<CropKey, number>> = {
  kale: 8, collards: 8, brusselssprouts: 6, spinach: 5, arugula: 4, greenonions: 4, parsley: 4,
  chard: 3, bokchoy: 3, cabbage: 3, lettuce: 2, cilantro: 2, broccoli: 2, peas: 1,
};

/** A frost-hardy crop whose harvest runs into the fall keeps going until a
 * few weeks after the first fall frost. A spring planting (one that wraps
 * up long before fall) is left alone: those greens bolt in summer heat. */
function hardyHarvestEnd(crop: CropKey, start: Date, end: Date, frostDates: FrostEstimate | null | undefined): Date {
  const weeks = FROST_HARDY_HARVEST_WEEKS[crop];
  const fallMonthDay = coolSeasonFirstFrostMonthDay(frostDates);
  if (!weeks || !fallMonthDay) return end;
  let frost = parseMonthDay(fallMonthDay, start.getFullYear());
  if (frost.getTime() < start.getTime()) frost = parseMonthDay(fallMonthDay, start.getFullYear() + 1);
  if (frost.getTime() - end.getTime() > 10 * 7 * 86400000) return end;
  const extended = addWeeks(frost, weeks);
  return extended.getTime() > end.getTime() ? extended : end;
}

/** Crops whose estimated harvest window covers `date` — a rough date-based
 * projection from SEASON_SHAPE's sow/grow/harvest proportions applied to
 * the crop's planted date, unlike getAlerts' severity='soon' "ready to
 * pick" signal, which is precise but only ever evaluates today's actual
 * tracked state (see STAGE_TABLE in alertsEngine.ts) and has nothing to
 * say about a date weeks or months out. This is what lets Calendar
 * highlight a likely-harvest window when browsing ahead, where getAlerts
 * is silent. Deliberately kept separate from getTasksForDate's own task
 * list rather than folded in as another task, so it doesn't create a
 * second, less precise "is it ready" signal next to today's real one —
 * callers that want a highlight (not a checkable task) call this
 * directly. */
export function harvestWindowsFor(profile: GardenProfile, date: Date): HarvestWindow[] {
  const windows: HarvestWindow[] = [];
  for (const crop of profile.crops) {
    if (crop === 'other') continue;
    const shape = SEASON_SHAPE[crop];
    const plantedDateStr = profile.plantedDates?.[crop];
    if (!shape || !plantedDateStr) continue;
    if (isSeasonOver(profile, crop, date)) continue;
    const planted = new Date(plantedDateStr);
    const totalDays = shape.weeks * 7;
    const harvestStartDay = (totalDays * (shape.sow + shape.grow)) / 100;
    const start = new Date(planted.getTime() + harvestStartDay * 86400000);
    const end = hardyHarvestEnd(crop, start, new Date(planted.getTime() + totalDays * 86400000), profile.frostDates);
    if (date.getTime() >= start.getTime() && date.getTime() <= end.getTime()) {
      windows.push({ crop, start, end });
    }
  }
  return windows;
}

/** When a planted crop's harvest window is estimated to open: the same
 * projection harvestWindowsFor uses (SEASON_SHAPE applied to the planted
 * date). Null for a crop with no planted date, no season shape, or one
 * whose season is already over. The kitchen "almost ready" reminder uses
 * this to say a crop is close a few days ahead. */
export function harvestWindowStart(profile: GardenProfile, crop: CropKey, today: Date = new Date()): Date | null {
  if (crop === 'other') return null;
  const shape = SEASON_SHAPE[crop];
  const plantedDateStr = profile.plantedDates?.[crop];
  if (!shape || !plantedDateStr) return null;
  if (isSeasonOver(profile, crop, today)) return null;
  const planted = new Date(plantedDateStr);
  const harvestStartDay = (shape.weeks * 7 * (shape.sow + shape.grow)) / 100;
  return new Date(planted.getTime() + harvestStartDay * 86400000);
}

export interface SeedWindow {
  crop: CropKey;
  harvestId: string;
  start: Date;
  end: Date;
}

/** The same kind of forward-looking, fuzzy-window estimate as
 * harvestWindowsFor, but for when a final harvest's seeds are likely ready
 * to collect (see SEED_COLLECTION_WINDOW_START_WEEKS/END_WEEKS above) —
 * lets Calendar highlight the days leading up to getSeedCollectionReminders'
 * one precise, checkable due day the same way it already does for a
 * regular harvest. */
export function seedCollectionWindowsFor(profile: GardenProfile, date: Date): SeedWindow[] {
  const windows: SeedWindow[] = [];
  for (const h of profile.harvests ?? []) {
    if (!h.isFinalHarvest || h.crop === 'other' || SEED_SAVE_EXCLUDED.has(h.crop)) continue;
    const harvestDate = new Date(h.dateISO);
    const start = addWeeks(harvestDate, SEED_COLLECTION_WINDOW_START_WEEKS);
    const end = addWeeks(harvestDate, SEED_COLLECTION_WINDOW_END_WEEKS);
    if (date.getTime() >= start.getTime() && date.getTime() <= end.getTime()) {
      windows.push({ crop: h.crop, harvestId: h.id, start, end });
    }
  }
  return windows;
}

/** Any date's task list — watering pattern, reminders explicitly scheduled
 * for that date, and (for Pro) crop guidance. Read-only; used by the
 * Calendar. Today's cell mirrors Home's task list exactly (the same
 * severity='soon' alerts — "Plant Broccoli now" for a not-yet-planted crop
 * whose window is open, or "Water frequently, celery stays thirsty" for an
 * already-planted one), since that's the live, currently-true state Home
 * itself shows — it isn't tied to a single fixed calendar day, and it
 * keeps showing there, unchanged, for as many days as it takes until the
 * user checks it off or the crop's stage moves on. Checking a task off on
 * Home shares the same task id, so it drops off today's calendar cell too
 * (unlike Home, which keeps a checked task visible with a checkmark — the
 * calendar has no checkbox of its own, so a lingering checked-off entry
 * would just read as still-outstanding). Other days show two kinds of
 * fixed-date markers: a not-yet-planted crop's own calculated target date,
 * and — for an already-planted crop with a real plantedDates entry —
 * every date another succession-sowing or fertilizing round comes due
 * (see successionDueDates/getFeedReminders), not just the next one, so
 * browsing ahead across the whole season shows "Sow more Arugula" or
 * "Fertilize Lemon tree" landing on every date it's actually due, up
 * through the crop's real, frost-bounded window — a perennial's recurring
 * every year it stays established, an annual's only through its own single
 * season — instead of a single occurrence or an indefinite run into
 * winter. A tree crop's own water-check reminder (getTreeWateringReminders)
 * also shows on any date it's due, but on a fixed calendar cadence rather
 * than one anchored to a planting date, since it only needs to know the
 * tree is planted, not precisely when. An already-planted crop's other,
 * non-dated ongoing care alerts (STAGE_TABLE's "keep soil evenly moist")
 * still only ever show on today, since there's no fixed date to hang
 * those on. */
export function getTasksForDate(profile: GardenProfile, date: Date, today: Date = new Date()): DailyTask[] {
  const tasks: DailyTask[] = [];
  const result = scheduleFor(profile, today);
  const waterId = `water-${dateKey(date)}`;
  // Rain only tells us about today, so a skip applies to today's cell only.
  const skippedForRain = !!result.rainSkip && sameDay(date, today);
  if (!skippedForRain && wateringDaysOfWeek(result.sessionsPerWeek).includes(date.getDay()) && !isTaskComplete(profile, waterId)) {
    tasks.push({
      id: waterId,
      icon: '💧',
      iconBg: colors.selectedBg,
      title: 'Water the garden',
      detail: `${waterAmountLabel(profile, result)} · ${timeOfDayLabel(result.timeOfDay)}`,
      category: 'tend',
    });
  }
  for (const t of skippedForRain && result.rainSkip!.kind !== 'enough' ? [] : getTreeWateringReminders(profile, date)) {
    if (!isTaskComplete(profile, t.id)) tasks.push(t);
  }
  for (const r of profile.scheduledReminders) {
    if (sameDay(new Date(r.dateISO), date)) {
      const crop = profile.crops.find((c) => c.toLowerCase() === r.cropLabel.toLowerCase());
      tasks.push({
        id: `reminder-${r.id}`,
        icon: crop ? cropIcon(crop) : '🌱',
        crop: crop ? (crop as CropKey) : undefined,
        iconBg: cropIconBg((crop ?? 'other') as CropKey),
        title: r.title,
        detail: r.body,
        category: categorize(r.title || r.body),
      });
    }
  }
  // A harvest already logged (Log a pick) on this exact date, shown as a
  // read-only record of what actually happened rather than something to
  // do — there's nothing to check off, so this deliberately isn't in
  // getTodayTasks (Home's actionable list) or gated by isTaskComplete, only
  // here, where Calendar can show it on the day it happened. Not Pro-gated,
  // since logging a harvest at all isn't a Pro feature.
  for (const h of profile.harvests ?? []) {
    if (h.crop === 'other' || !sameDay(new Date(h.dateISO), date)) continue;
    tasks.push({
      id: `harvested-${h.id}`,
      icon: cropIcon(h.crop),
      crop: h.crop,
      iconBg: cropIconBg(h.crop),
      title: `Picked ${cropInSentence(h.crop)}`,
      detail: h.note.trim() || `${h.weightLbs} lb${h.weightLbs === 1 ? '' : 's'} picked`,
      category: 'harvest',
    });
  }
  // Seed starting isn't Pro-gated — see the Seed starting section above.
  // Today's cell mirrors Home (steps carry over until done); any other
  // day shows only the steps dated for it.
  if (sameDay(date, today)) {
    tasks.push(...seedStepsForToday(profile, today).filter((t) => !isTaskComplete(profile, t.id)));
  } else {
    tasks.push(...seedStepsOnDate(profile, date, today));
  }
  if (sameDay(date, today)) {
    const alerts = getAlerts(profile.crops, resolvedPlantedWeeks(profile, today), profile.weather, profile.frostDates);
    for (const a of alerts) {
      if (a.severity !== 'soon') continue;
      // Growth-stage advice doesn't apply to a crop out of season (see seasonFit).
      if (isOutOfSeason(profile, a.crop, today) || isRestingPerennial(profile, a.crop, today)) continue;
      // A crop being started from seed gets its own dated steps instead
      // of the generic "plant it now" alert.
      if (activeSeedStartPlan(profile, a.crop, today)) continue;
      // Watering advice is folded into the watering card (wateringNotes).
      if (isWateringAdvice(a)) continue;
      const id = `alert-${a.crop}-${a.headline}-${dateKey(today)}`;
      if (isTaskComplete(profile, id)) continue;
      tasks.push({
        id,
        icon: cropIcon(a.crop),
        crop: a.crop,
        iconBg: cropIconBg(a.crop),
        title: a.headline,
        detail: a.detail,
        category: categorize(a.headline + ' ' + a.detail),
      });
    }
    for (const t of getSuccessionReminders(profile, today)) {
      if (isTaskComplete(profile, t.id)) continue;
      tasks.push(t);
    }
    for (const t of [...getFeedReminders(profile, today), ...getNettingReminders(profile, today)]) {
      if (isTaskComplete(profile, t.id)) continue;
      tasks.push(t);
    }
    for (const t of getSeedCollectionReminders(profile, today)) {
      if (isTaskComplete(profile, t.id)) continue;
      tasks.push(t);
    }
    for (const t of [frostProtectionTask(profile, today), pickGreensTask(profile, today, today), ...seasonOverTasks(profile, today)]) {
      if (t && !isTaskComplete(profile, t.id)) tasks.push(t);
    }
  } else {
    for (const crop of profile.crops) {
      if (crop === 'other') continue;
      const bucket = effectiveBucket(profile, crop, today);
      if (bucket === 'w0') {
        // Its start/harden/transplant steps replace this single date.
        if (activeSeedStartPlan(profile, crop, today)) continue;
        const guidance = plantingGuidanceFor(crop, profile.frostDates, today);
        if (guidance.date && sameDay(guidance.date, date)) {
          tasks.push({
            id: `plant-${crop}-${dateKey(date)}`,
            icon: cropIcon(crop),
            crop: crop,
            iconBg: cropIconBg(crop),
            title: guidance.headline,
            detail: guidance.detail,
            category: 'tend',
          });
        }
        continue;
      }
      const info = SUCCESSION_INFO[crop];
      const plantedDate = profile.plantedDates?.[crop];
      if (!info || !plantedDate) continue;
      const planted = new Date(plantedDate);
      const seasonEnd = seasonEndForSuccession(planted, profile.frostDates, info.cutoffWeeksBeforeFrost);
      const due = successionDueDates(planted, info.everyWeeks, seasonEnd).find((d) => sameDay(d.date, date));
      if (!due) continue;
      const id = `succession-${crop}-${due.cycle}`;
      if (isTaskComplete(profile, id)) continue;
      tasks.push({
        id,
        icon: cropIcon(crop),
        crop: crop,
        iconBg: cropIconBg(crop),
        title: `Sow more ${cropInSentence(crop)}`,
        detail: info.note,
        category: 'tend',
      });
    }
    for (const t of [...getFeedReminders(profile, date, today), ...getNettingReminders(profile, date)]) {
      if (isTaskComplete(profile, t.id)) continue;
      tasks.push(t);
    }
    for (const t of getSeedCollectionReminders(profile, date)) {
      if (isTaskComplete(profile, t.id)) continue;
      tasks.push(t);
    }
    const greens = pickGreensTask(profile, date, today);
    if (greens && !isTaskComplete(profile, greens.id)) tasks.push(greens);
  }
  // Same as Home: several picking tasks show as one (and stay hidden once
  // that one is checked off).
  return mergePickTasks(tasks, date).filter((t) => !t.id.startsWith(PICK_TASK_PREFIX) || !isTaskComplete(profile, t.id));
}

// ---- Cold-weather care ---------------------------------------------------
// What crops already in the ground need through the cold months. Pro, like
// the other care alerts (see getAlerts' "Stage & harvest alerts").

// Overnight low (°F) at or below which a planted crop should be covered.
// Rough, conservative garden-guide numbers, not a promise about any one
// variety: tender summer crops are hurt by any frost, cool-season crops
// shrug off a light one, and the hardiest greens are fine into the 20s.
const FROST_COVER_AT_F: Partial<Record<CropKey, number>> = {
  tomatoes: 34, peppers: 34, eggplant: 34, cucumbers: 34, squash: 34, zucchini: 34, pumpkin: 34,
  watermelon: 34, cantaloupe: 34, beans: 34, corn: 34, okra: 34, basil: 34, sweetpotatoes: 34,
  tomatillos: 34,
  marigold: 34, zinnia: 34, cosmos: 34, dahlias: 34,
  lemon: 32, lime: 32, orange: 32, kumquat: 32, avocado: 32,
  lettuce: 28, chard: 28, bokchoy: 28, arugula: 28, broccoli: 28, cauliflower: 28, cabbage: 28,
  kohlrabi: 28, peas: 28, cilantro: 28,
  kale: 20, collards: 20, spinach: 20, brusselssprouts: 20,
};

const POTTED_TREES = new Set<CropKey>(['lemon', 'lime', 'orange', 'kumquat', 'avocado']);

function joinCrops(crops: CropKey[]): string {
  const names = crops.map(cropInSentence);
  if (names.length <= 1) return names.join('');
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}

/** One combined task for tonight, naming every planted crop the forecast
 * low will hurt — or null if nothing needs covering. Weather-driven, so
 * today only: there's no forecast for a day browsed weeks ahead. */
/** "Clear out X" once frost has ended a frost-tender crop's season.
 * Checking it off moves the crop back to not planted (see toggleTask), so
 * next spring's planting date shows up. */
export function seasonOverTasks(profile: GardenProfile, today: Date): DailyTask[] {
  const tasks: DailyTask[] = [];
  for (const crop of profile.crops) {
    if (crop === 'other') continue;
    const fit = seasonFit(profile, crop, today);
    if (fit.kind !== 'over') continue;
    const next = fit.nextPlant
      ? ` Next spring, plant around ${fit.nextPlant.toLocaleDateString(undefined, { month: 'long', day: 'numeric' })}.`
      : '';
    tasks.push({
      id: `seasonover-${crop}-${dateKey(fit.seasonEnd)}`,
      icon: cropIcon(crop),
      crop: crop,
      iconBg: cropIconBg(crop),
      title: `Clear out ${cropInSentence(crop)}`,
      detail: `Cold weather ends the season for ${cropInSentence(crop)}. Harvest anything left, then pull the plants and compost them.${next}`,
      category: 'tend',
    });
  }
  return tasks;
}

/** Moves a crop back to "not planted", keeping it in the garden. */
export function resetToNotPlanted(profile: GardenProfile, crop: CropKey): GardenProfile {
  const plantedDates = { ...profile.plantedDates };
  delete plantedDates[crop];
  return { ...profile, plantedWeeks: { ...profile.plantedWeeks, [crop]: 'w0' }, plantedDates };
}

function frostProtectionTask(profile: GardenProfile, today: Date): DailyTask | null {
  const low = profile.weather?.tonightLowF;
  if (low == null) return null;
  const atRisk = profile.crops.filter((c): c is CropKey => {
    const limit = FROST_COVER_AT_F[c as CropKey];
    return (
      limit != null &&
      low <= limit &&
      effectiveBucket(profile, c as CropKey, today) !== 'w0' &&
      !isSeasonOver(profile, c as CropKey, today)
    );
  });
  if (atRisk.length === 0) return null;
  const inBeds = atRisk.filter((c) => !POTTED_TREES.has(c));
  const trees = atRisk.filter((c) => POTTED_TREES.has(c));
  const parts = [`Tonight's low is ${low}°F.`];
  if (inBeds.length) {
    parts.push(`Cover ${joinCrops(inBeds)} with frost cloth or an old sheet before sunset, and uncover in the morning.`);
  }
  if (trees.length) {
    parts.push(`Move potted ${joinCrops(trees)} into a garage or against the house.`);
  }
  return {
    id: `frost-${dateKey(today)}`,
    icon: '🥶',
    iconBg: colors.selectedBg,
    title: 'Protect your plants from frost tonight',
    detail: parts.join(' '),
    category: 'tend',
  };
}

// Long-producing, cut-and-come-again greens with no harvest reminder of
// their own (their stage alerts are informational). Lettuce, spinach,
// arugula, and bok choy already get a "harvest soon" alert, so they're
// left out rather than nudged twice.
const PICK_GREENS: CropKey[] = ['kale', 'chard', 'collards'];
const PICK_GREENS_DAY = 6; // Saturday

/** A weekly "pick your greens" task on PICK_GREENS_DAY, listing every one
 * of PICK_GREENS that's planted and big enough to harvest. */
function pickGreensTask(profile: GardenProfile, date: Date, today: Date): DailyTask | null {
  if (date.getDay() !== PICK_GREENS_DAY) return null;
  const ready = PICK_GREENS.filter((c) => {
    if (!profile.crops.includes(c)) return false;
    const bucket = effectiveBucket(profile, c, sameDay(date, today) ? today : date);
    return bucket === 'w4' || bucket === 'w8';
  });
  if (ready.length === 0) return null;
  return {
    id: `pickgreens-${dateKey(date)}`,
    icon: '🥬',
    iconBg: colors.selectedBg,
    title: `Pick your ${joinCrops(ready)}`,
    detail: 'Take the biggest outer leaves and leave the center to keep growing. Regular picking keeps new leaves coming all winter.',
    category: 'harvest',
  };
}

// ---- One card for picking ------------------------------------------------
// A crop's "ready to pick" alert and the weekly greens task are all the
// same job: go out and pick. Shown separately they read as overlapping
// ("Harvest the lettuce" next to "Pick your kale, chard and collards"), so
// when more than one is due they become one task with a line per crop.

// Short versions of each crop's picking advice, for those lines.
const PICK_LINE: Partial<Record<CropKey, string>> = {
  broccoli: 'cut the main head while the buds are tight and green',
  lettuce: 'pick the outer leaves, or cut the whole head',
  strawberries: 'pick the berries once they turn fully red',
  peas: 'pick the pods once they fill out',
  beans: 'pick the pods before they get tough',
  zucchini: 'pick them small, before they get big and tough',
  cucumbers: 'look under the leaves for ones ready to pick',
  okra: 'pick the pods while they are small',
  kohlrabi: 'pick while the bulb is still small',
  tomatillos: 'pick once the husks start to split',
};

function isPickTask(t: DailyTask): boolean {
  if (t.id.startsWith('pickgreens-')) return true;
  return t.id.startsWith('alert-') && t.category === 'harvest' && !!t.crop;
}

function pickLine(t: DailyTask): { label: string; text: string } {
  if (t.id.startsWith('pickgreens-')) {
    const crops = t.title.replace(/^Pick your /, '');
    return { label: crops.charAt(0).toUpperCase() + crops.slice(1), text: 'take the biggest outer leaves' };
  }
  const crop = t.crop!;
  if (/give it shade/.test(t.title)) return { label: cropLabel(crop), text: 'pick soon or give it shade, the heat can make it bolt' };
  const first = t.detail.split(/(?<=\.)\s/)[0].replace(/\.$/, '');
  return { label: cropLabel(crop), text: PICK_LINE[crop] ?? first.charAt(0).toLowerCase() + first.slice(1) };
}

export const PICK_TASK_PREFIX = 'pick-';

/** Two or more picking tasks on one day become a single "Pick from your
 * garden" task, in the place of the first one. One alone is left as is. */
export function mergePickTasks(tasks: DailyTask[], date: Date): DailyTask[] {
  // A green with a heat warning doesn't also need its everyday picking tip.
  const shaded = new Set(tasks.filter((t) => isPickTask(t) && /give it shade/.test(t.title)).map((t) => t.crop));
  tasks = tasks.filter((t) => !(isPickTask(t) && shaded.has(t.crop) && !/give it shade/.test(t.title)));
  const picks = tasks.filter(isPickTask);
  if (picks.length < 2) return tasks;
  const lines = picks.map(pickLine);
  const merged: DailyTask = {
    id: `${PICK_TASK_PREFIX}${dateKey(date)}`,
    icon: '🥬',
    iconBg: colors.selectedBg,
    title: 'Pick from your garden',
    detail: lines.map((l) => `${l.label}: ${l.text}`).join(' · '),
    category: 'harvest',
    lines,
  };
  const at = tasks.indexOf(picks[0]);
  const rest = tasks.filter((t) => !isPickTask(t));
  rest.splice(tasks.slice(0, at).filter((t) => !isPickTask(t)).length, 0, merged);
  return rest;
}

// ---- Seed starting -------------------------------------------------------
// Crops that can be started indoors get three dated steps instead of one
// "plant it" date: start seeds indoors → start hardening off → transplant.
// Free for everyone (the dates are the feature); push and email reminders
// for them are Pro, like every other reminder — see nudgeEngine.ts.

const SEED_STEP_PREFIXES = ['seedstart-', 'hardenoff-', 'transplant-'];

export function isSeedStartTask(taskId: string): boolean {
  return SEED_STEP_PREFIXES.some((p) => taskId.startsWith(p));
}

/** The crop a transplant- task id belongs to, or null for any other id.
 * Ids are `transplant-${crop}-${YYYY-MM-DD}`. */
/** The crop a task puts in the ground, if checking it off means "it's
 * planted": transplanting seedlings, the dated "Plant X" task, or Home's
 * "Plant X now" alert for a crop that isn't planted yet. */
function plantingTaskCrop(taskId: string): CropKey | null {
  const m =
    taskId.match(/^transplant-([a-z]+)-\d{4}-\d{2}-\d{2}$/) ??
    taskId.match(/^plant-([a-z]+)-\d{4}-\d{2}-\d{2}$/) ??
    taskId.match(/^alert-([a-z]+)-Plant .+-\d{4}-\d{2}-\d{2}$/);
  return m ? (m[1] as CropKey) : null;
}

/** This crop's seed-start dates, if the user is starting it from seed:
 * null once it's planted, when they've chosen to buy seedlings instead
 * (profile.skipIndoorStart), or when it isn't started indoors this season. */
export function activeSeedStartPlan(profile: GardenProfile, crop: CropKey, today: Date = new Date()): SeedStartPlan | null {
  if (crop === 'other') return null;
  if (profile.skipIndoorStart?.includes(crop)) return null;
  if (effectiveBucket(profile, crop, today) !== 'w0') return null;
  return seedStartPlan(crop, profile.frostDates, today);
}

function shortDate(d: Date): string {
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

export type SeedStep = 'start' | 'harden' | 'transplant';

/** The task for one step of a crop's plan. Ids are keyed by the season's
 * transplant date, so a check-off sticks for that season only. */
export function seedStepTask(crop: CropKey, plan: SeedStartPlan, step: SeedStep): DailyTask {
  const label = cropInSentence(crop);
  const key = dateKey(plan.transplant);
  const base = { icon: cropIcon(crop), iconBg: cropIconBg(crop), crop, category: 'tend' as const };
  if (step === 'start') {
    return {
      ...base,
      id: `seedstart-${crop}-${key}`,
      title: `Sow ${label} indoors`,
      detail: `Sow in a tray under a grow light. They'll move outside around ${shortDate(plan.transplant)}.`,
      guide: true,
    };
  }
  if (step === 'harden') {
    return {
      ...base,
      id: `hardenoff-${crop}-${key}`,
      title: `Start hardening off ${label}`,
      detail: `Set seedlings outside a little longer each day this week, starting with an hour in shade. Transplant around ${shortDate(plan.transplant)}.`,
      guide: true,
    };
  }
  return {
    ...base,
    id: `transplant-${crop}-${key}`,
    title: `Transplant ${label} into the garden`,
    detail: `Plant at the same depth they sat in their pots, then water well. ${plan.note}`,
  };
}

/** Seed-start steps due exactly on `date` — Calendar's view, and what
 * reminders are planned from. */
function seedStepsOnDate(profile: GardenProfile, date: Date, today: Date): DailyTask[] {
  const tasks: DailyTask[] = [];
  for (const crop of profile.crops) {
    const plan = activeSeedStartPlan(profile, crop, today);
    if (!plan) continue;
    const steps: [SeedStep, Date][] = [['start', plan.startIndoors], ['harden', plan.hardenOff], ['transplant', plan.transplant]];
    for (const [step, when] of steps) {
      if (!sameDay(when, date)) continue;
      const task = seedStepTask(crop, plan, step);
      if (!isTaskComplete(profile, task.id)) tasks.push(task);
    }
  }
  return tasks;
}

/** Home's view: each step stays on the list from its date until it's
 * checked off or the next step's date arrives — like watering, a missed
 * day doesn't make a job vanish. Transplant stays until done, since that's
 * what marks the crop as planted. */
function seedStepsForToday(profile: GardenProfile, today: Date): DailyTask[] {
  const tasks: DailyTask[] = [];
  for (const crop of profile.crops) {
    const plan = activeSeedStartPlan(profile, crop, today);
    if (!plan) continue;
    const step = activeSeedStep(plan, today);
    if (step) tasks.push(seedStepTask(crop, plan, step));
  }
  return tasks;
}

/** Which step's date has most recently arrived, or null before the
 * start-indoors date. */
function activeSeedStep(plan: SeedStartPlan, today: Date): SeedStep | null {
  const reached = (d: Date) => today.getTime() >= d.getTime() || sameDay(today, d);
  if (reached(plan.transplant)) return 'transplant';
  if (reached(plan.hardenOff)) return 'harden';
  if (reached(plan.startIndoors)) return 'start';
  return null;
}

/** What a crop's own page should headline: the step that's due now, or —
 * before the first one — the start-indoors step that's coming up. */
export function currentSeedStep(
  profile: GardenProfile,
  crop: CropKey,
  today: Date = new Date()
): { task: DailyTask; date: Date; upcoming: boolean } | null {
  const plan = activeSeedStartPlan(profile, crop, today);
  if (!plan) return null;
  const step = activeSeedStep(plan, today);
  const dates: Record<SeedStep, Date> = { start: plan.startIndoors, harden: plan.hardenOff, transplant: plan.transplant };
  if (!step) return { task: seedStepTask(crop, plan, 'start'), date: plan.startIndoors, upcoming: true };
  // The step in progress by date may already be checked off (seeds sown on
  // day one): headline the next step instead, so the crop's page doesn't
  // keep saying "Sow Peppers indoors" for the nine weeks until hardening
  // off begins.
  const order: SeedStep[] = ['start', 'harden', 'transplant'];
  let i = order.indexOf(step);
  while (i < order.length && isTaskComplete(profile, seedStepTask(crop, plan, order[i]).id)) i++;
  if (i >= order.length) return null;
  const next = order[i];
  return { task: seedStepTask(crop, plan, next), date: dates[next], upcoming: next !== step && dates[next].getTime() > today.getTime() };
}

/** How far ahead of the first sowing the "seed season is coming" card
 * shows on Home, and when its one push notification goes out: time
 * enough to read the guide and for supplies to arrive. */
export const SEED_SEASON_CARD_DAYS = 21;
export const SEED_SEASON_NUDGE_DAYS = 14;

/** The garden's first start-indoors date still ahead of `today` (or today
 * itself), and which crop it's for. Null when nothing is being started
 * from seed. */
export function firstSeedSowing(profile: GardenProfile, today: Date = new Date()): { date: Date; crop: CropKey } | null {
  const startOfToday = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  let best: { date: Date; crop: CropKey } | null = null;
  for (const crop of profile.crops) {
    if (crop === 'other') continue;
    const plan = activeSeedStartPlan(profile, crop, today);
    if (!plan || plan.startIndoors.getTime() < startOfToday.getTime()) continue;
    if (!best || plan.startIndoors.getTime() < best.date.getTime()) best = { date: plan.startIndoors, crop };
  }
  return best;
}

/** Whether Home should show the seed-season card today: within
 * SEED_SEASON_CARD_DAYS of the first sowing, and not dismissed for it. */
export function seedSeasonCard(profile: GardenProfile, today: Date = new Date()): { date: Date; crop: CropKey } | null {
  const first = firstSeedSowing(profile, today);
  if (!first) return null;
  const days = Math.round((first.date.getTime() - new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime()) / 86400000);
  if (days > SEED_SEASON_CARD_DAYS) return null;
  if (profile.seedSeasonCardDismissed === dateKey(first.date)) return null;
  return first;
}

/** Home's "Get your soil ready" card (Soil 101): from six weeks before
 * the last spring frost to two weeks after it, when beds get prepared for
 * spring planting. Returns that spring's last frost date, or null outside
 * the window, with nothing in the garden, or once dismissed for that
 * spring. */
export const SOIL_CARD_WEEKS_BEFORE = 6;
export const SOIL_CARD_WEEKS_AFTER = 2;
export function soilSeasonCard(profile: GardenProfile, today: Date = new Date()): { lastFrost: Date } | null {
  const md = profile.frostDates?.lastFrostMonthDay;
  if (!md || !profile.crops.some((c) => c !== 'other')) return null;
  const day = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  for (const year of [today.getFullYear(), today.getFullYear() + 1]) {
    const lastFrost = parseMonthDay(md, year);
    if (day >= addWeeks(lastFrost, -SOIL_CARD_WEEKS_BEFORE) && day <= addWeeks(lastFrost, SOIL_CARD_WEEKS_AFTER)) {
      return profile.soilCardDismissed === dateKey(lastFrost) ? null : { lastFrost };
    }
  }
  return null;
}

/** The soonest seed-start step still ahead (after today) across the
 * garden — Home's "Next up" line during the cold months. */
export function nextSeedStep(profile: GardenProfile, today: Date = new Date()): { date: Date; task: DailyTask } | null {
  let best: { date: Date; task: DailyTask } | null = null;
  for (const crop of profile.crops) {
    const plan = activeSeedStartPlan(profile, crop, today);
    if (!plan) continue;
    const steps: [SeedStep, Date][] = [['start', plan.startIndoors], ['harden', plan.hardenOff], ['transplant', plan.transplant]];
    for (const [step, when] of steps) {
      if (when.getTime() <= today.getTime() || sameDay(when, today)) continue;
      if (!best || when.getTime() < best.date.getTime()) best = { date: when, task: seedStepTask(crop, plan, step) };
    }
  }
  return best;
}

/** A crop-stage alert that's really watering advice ("Water on a
 * consistent schedule", "Keep the soil consistently moist"). You can't do
 * and tick off "water consistently", so these aren't tasks: Home shows
 * them as one-line notes inside its watering card instead, next to the
 * actual schedule they're about. */
export function isWateringAdvice(a: GardenAlert): boolean {
  return /\bwater|moist|dry out|dry spell|thirsty/i.test(a.headline);
}

export interface WateringNote {
  crop: CropKey;
  text: string;
}

/** Today's watering advice, at most one line per crop, for Home's
 * watering card. Pro, like the alerts it comes from. */
export function wateringNotes(profile: GardenProfile, today: Date = new Date()): WateringNote[] {
  const seen = new Set<CropKey>();
  const notes: WateringNote[] = [];
  for (const a of getAlerts(profile.crops, resolvedPlantedWeeks(profile, today), profile.weather, profile.frostDates)) {
    if (a.severity !== 'soon' || !isWateringAdvice(a) || seen.has(a.crop)) continue;
    if (effectiveBucket(profile, a.crop, today) === 'w0') continue;
    if (isOutOfSeason(profile, a.crop, today)) continue;
    seen.add(a.crop);
    notes.push({ crop: a.crop, text: a.headline });
  }
  return notes;
}

/** Whether a task is part of watering (the bed's schedule or a tree's soil
 * check), which Home and Calendar show as one watering entry. */
export function isWateringTask(taskId: string): boolean {
  return taskId.startsWith('water-') || taskId.startsWith('treewater-');
}

const BERRY_BUSHES = new Set<string>(['blueberries', 'raspberries']);

/** The title for a day's soil checks when the bed itself isn't due:
 * "Check your trees", or berries, since the same reminder covers both. */
export function soilCheckTitle(tasks: DailyTask[]): string {
  const crops = tasks.filter((t) => t.id.startsWith('treewater-') && t.crop).map((t) => t.crop!);
  const berries = crops.filter((c) => BERRY_BUSHES.has(c));
  const trees = crops.length - berries.length;
  if (berries.length > 0 && trees > 0) return 'Check your trees and berries';
  if (berries.length > 0) return berries.length === 1 ? `Check your ${cropInSentence(berries[0])}` : 'Check your berries';
  return trees === 1 ? 'Check your tree' : 'Check your trees';
}

/** A day's watering as one entry for the Calendar: the bed's session and
 * any tree soil checks combined, first in the list, instead of a separate
 * row for each. */
export function mergeWateringTasks(tasks: DailyTask[]): DailyTask[] {
  const water = tasks.filter((t) => isWateringTask(t.id));
  if (water.length <= 1) return tasks;
  const bed = water.find((t) => t.id.startsWith('water-'));
  const trees = water.filter((t) => t.id.startsWith('treewater-')).map((t) => t.title.replace(/^Water /, ''));
  const treeLine = trees.length > 0 ? `Check the soil: ${trees.join(', ')}` : '';
  const merged: DailyTask = {
    id: bed?.id ?? water[0].id,
    icon: '💧',
    iconBg: colors.selectedBg,
    title: bed ? 'Water the garden' : soilCheckTitle(water),
    detail: bed ? [bed.detail, treeLine].filter(Boolean).join(' · ') : treeLine,
    category: 'tend',
  };
  return [merged, ...tasks.filter((t) => !isWateringTask(t.id))];
}

/** Today's checkable tasks — watering plus, for Pro, any crop-stage alert
 * urgent enough to act on today (the "Stage & harvest alerts" Pro benefit —
 * see PaywallScreen.tsx). Nothing here is ever from the future: watering
 * only ever reflects the most recent scheduled day at or before today, and
 * alerts only fire once their own condition (e.g. a planting date) is
 * actually due. If that most recent scheduled watering never got checked
 * off, it stays exactly as-is under its original date/id rather than
 * disappearing — it keeps showing, one day at a time, until it's done or a
 * later scheduled day replaces it as "most recent."
 *
 * Alerts work differently: their id is scoped to today's date, so they
 * naturally rotate as a crop's stage (and its headline) moves forward, and
 * reset fresh each day rather than staying "done" forever — that's
 * deliberate, since most of them are ongoing care reminders (e.g. "keep
 * soil evenly moist") rather than a one-time box to check. */
export function getTodayTasks(profile: GardenProfile, today: Date = new Date()): DailyTask[] {
  const tasks: DailyTask[] = [];
  const result = scheduleFor(profile, today);
  const waterDate = mostRecentWateringDay(result.sessionsPerWeek, today);
  const waterId = `water-${dateKey(waterDate)}`;
  // sessionsPerWeek is 0 for an all-tree garden (nothing in the bed to
  // water) — see computeSchedule in scheduleEngine.ts. mostRecentWateringDay
  // has no "no watering day" of its own to return, so this is checked here
  // instead of trusting it to come back empty.
  // A soaking rain, one on the way, or a week's rain that already covers
  // the garden: no watering today (Home explains why; see rainSkipText).
  if (result.sessionsPerWeek > 0 && !result.rainSkip && !isTaskComplete(profile, waterId)) {
    tasks.push({
      id: waterId,
      icon: '💧',
      iconBg: colors.selectedBg,
      title: 'Water the garden',
      detail: `${waterAmountLabel(profile, result)} · ${timeOfDayLabel(result.timeOfDay)}`,
      category: 'tend',
    });
  }
  // Trees are deep-rooted, so a soaking (or one coming) covers them too;
  // a week of light rain doesn't.
  if (!result.rainSkip || result.rainSkip.kind === 'enough') tasks.push(...getTreeWateringReminders(profile, today));
  tasks.push(...seedStepsForToday(profile, today));
  {
    const alerts = getAlerts(profile.crops, resolvedPlantedWeeks(profile, today), profile.weather, profile.frostDates);
    for (const a of alerts) {
      if (a.severity !== 'soon') continue;
      // Growth-stage advice doesn't apply to a crop out of season (see seasonFit).
      if (isOutOfSeason(profile, a.crop, today) || isRestingPerennial(profile, a.crop, today)) continue;
      // A crop being started from seed gets its own dated steps instead
      // of the generic "plant it now" alert.
      if (activeSeedStartPlan(profile, a.crop, today)) continue;
      if (isWateringAdvice(a)) continue;
      tasks.push({
        id: `alert-${a.crop}-${a.headline}-${dateKey(today)}`,
        icon: cropIcon(a.crop),
        crop: a.crop,
        iconBg: cropIconBg(a.crop),
        title: a.headline,
        detail: a.detail,
        category: categorize(a.headline + ' ' + a.detail),
      });
    }
    tasks.push(...getSuccessionReminders(profile, today));
    tasks.push(...getFeedReminders(profile, today));
    tasks.push(...getNettingReminders(profile, today));
    tasks.push(...getSeedCollectionReminders(profile, today));
    const frost = frostProtectionTask(profile, today);
    if (frost) tasks.push(frost);
    tasks.push(...seasonOverTasks(profile, today));
    const greens = pickGreensTask(profile, today, today);
    if (greens) tasks.push(greens);
  }
  return mergePickTasks(tasks, today);
}

export function isTaskComplete(profile: GardenProfile, taskId: string): string | null {
  return profile.taskCompletions?.[taskId] ?? null;
}

export function toggleTask(profile: GardenProfile, taskId: string): GardenProfile {
  const completions = { ...(profile.taskCompletions ?? {}) };
  const completing = !completions[taskId];
  if (completing) {
    completions[taskId] = new Date().toISOString();
  } else {
    delete completions[taskId];
  }
  const updated = { ...profile, taskCompletions: completions };
  // Transplanting a seedling or doing a "Plant X now" task is planting it,
  // the same as tapping "Mark as planted", so the crop moves on to its
  // growing stages. Only a crop still marked not planted is touched, so an
  // existing planted date is never overwritten. Un-checking doesn't
  // un-plant: by then it really is in the ground, and My Garden can still
  // re-date it.
  // Clearing out a crop frost has finished moves it back to not planted,
  // so next spring's planting date shows up.
  const cleared = completing ? taskId.match(/^seasonover-([a-z]+)-\d{4}-\d{2}-\d{2}$/) : null;
  if (cleared && profile.crops.includes(cleared[1] as CropKey)) {
    return resetToNotPlanted(updated, cleared[1] as CropKey);
  }
  const crop = completing ? plantingTaskCrop(taskId) : null;
  return crop && profile.crops.includes(crop) && effectiveBucket(profile, crop) === 'w0'
    ? markPlanted(updated, crop)
    : updated;
}

function completedDateSet(profile: GardenProfile): Set<string> {
  const completions = profile.taskCompletions ?? {};
  return new Set(Object.values(completions).map((iso) => dateKey(new Date(iso))));
}

/** Consecutive days (walking back from today) with at least one completed
 * task. Today doesn't have to be done yet for the streak to still count —
 * it just resumes counting from yesterday until today closes out. */
export function computeStreak(profile: GardenProfile, today: Date = new Date()): number {
  const dates = completedDateSet(profile);
  const cursor = new Date(today);
  if (!dates.has(dateKey(cursor))) cursor.setDate(cursor.getDate() - 1);
  let streak = 0;
  while (dates.has(dateKey(cursor))) {
    streak++;
    cursor.setDate(cursor.getDate() - 1);
  }
  return streak;
}

/** Longest run of consecutive completed days ever, for the "your longest
 * run is N days" line — a real number derived from completion history. */
export function computeLongestStreak(profile: GardenProfile): number {
  const dates = Array.from(completedDateSet(profile)).sort();
  if (dates.length === 0) return 0;
  let longest = 1;
  let current = 1;
  for (let i = 1; i < dates.length; i++) {
    const prev = new Date(dates[i - 1]);
    const cur = new Date(dates[i]);
    const diffDays = Math.round((cur.getTime() - prev.getTime()) / 86400000);
    current = diffDays === 1 ? current + 1 : 1;
    longest = Math.max(longest, current);
  }
  return longest;
}
