// nudgeEngine.ts
// Decides which local notifications are worth sending, and what they say.
// Pure — notifications.ts does the actual scheduling.
//
// The rules, in order of how much they matter:
//  1. Only nudge for things that are genuinely a job for that day and easy
//     to miss without a reminder: planting, sowing a succession, feeding,
//     collecting seed, or a reminder the user set themselves. Routine
//     watering is NOT a daily nudge — it's the same every few days, people
//     learn it fast, and a buzz three times a week is exactly what gets
//     notifications turned off. It gets one weekly summary instead.
//  2. At most one notification per day. Several jobs on the same day are
//     bundled into one, by name.
//  3. Nothing due means no notification. There is no "nothing to do
//     today!" filler.
//  4. The plan only reaches HORIZON_DAYS ahead and is rebuilt every time
//     the app opens or the garden changes. Someone who stops opening the
//     app gets a few weeks of real reminders and then silence, rather than
//     being chased indefinitely.
//
// Today is deliberately skipped: the plan is rebuilt while the user is in
// the app, looking at today's tasks on Home, so a notification about them
// would only repeat what's on screen.

import { GardenProfile } from '../types';
import { IconName, iconForGlyph } from '../iconGlyphs';
import { DailyTask, dateKey, effectiveBucket, firstSeedSowing, harvestWindowStart, harvestWindowsFor, SEED_SEASON_NUDGE_DAYS, getTasksForDate, getTreeWateringReminders, isSeedStartTask, isTaskComplete, plantedBedCrops } from './taskEngine';
import { formatRain, formatWaterVolume } from '../utils/units';
import { computeSchedule, wateringDaysOfWeek, WeatherSnapshot } from './scheduleEngine';
import { bedCrops, cropLabel } from '../cropMeta';
import { CropKey } from './scheduleEngine';
import { RECIPE_REMINDERS } from '../content/recipeReminders';

export const HORIZON_DAYS = 21;
export const MORNING_HOUR = 8;
// Sunday evening — when people tend to plan their week.
export const WEEKLY_SUMMARY_DAY = 0;
export const WEEKLY_SUMMARY_HOUR = 18;

// Task id prefixes (see taskEngine.ts) that are worth a notification on
// the day they're due. Notably absent: water- (the bed's routine watering)
// and treewater- (a soil check every 3–5 days) — both folded into the
// weekly summary — and harvested-, which is a record, not a task.
const NUDGE_PREFIXES = ['plant-', 'succession-', 'feed-', 'net-', 'seeds-', 'reminder-', 'seedstart-', 'hardenoff-', 'transplant-'];

export interface PlannedNudge {
  id: string;
  fireAt: Date;
  title: string;
  body: string;
  /** Opens a crop's recipe when tapped (kitchen reminders). */
  recipeCrop?: CropKey;
}

// Kitchen reminders (plans/harvest-to-kitchen.md, phase 2): Thursday or
// Saturday morning, when people plan meals and shop.
export const KITCHEN_HOUR = 9;
const KITCHEN_DAYS = [4, 6];
// "Almost ready" means the harvest window opens within this many days.
const ALMOST_READY_DAYS = 6;

function isNudgeWorthy(profile: GardenProfile, task: DailyTask): boolean {
  return NUDGE_PREFIXES.some((p) => task.id.startsWith(p));
}

/** The jobs on `day` worth telling someone about ahead of time — shared by
 * the push plan below and the weekly email digest (subscribe-worker).
 * getTasksForDate doesn't completion-gate user-set reminders, so a job
 * checked off ahead of time is filtered out here too. */
export function nudgeWorthyTasks(profile: GardenProfile, day: Date, now: Date): DailyTask[] {
  return getTasksForDate(profile, day, now).filter((t) => isNudgeWorthy(profile, t) && !isTaskComplete(profile, t.id));
}

/** "Fertilize Tomatoes" → "fertilize tomatoes", for use mid-sentence. */
function lowerFirst(s: string): string {
  return s.charAt(0).toLowerCase() + s.slice(1);
}

function joinNames(items: string[]): string {
  if (items.length <= 1) return items.join('');
  return `${items.slice(0, -1).join(', ')} & ${items[items.length - 1]}`;
}

const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const FULL_DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

function firstSentence(text: string): string {
  const match = text.match(/^.*?[.!?](\s|$)/);
  return (match ? match[0] : text).trim();
}

// Notification titles: an emoji and a warmer line that makes the job sound
// like an occasion, with the plain instruction kept in the body. The task
// titles on Home ("Fertilize blueberries") are written to be checked off;
// read cold on a lock screen they were flat (TestFlight note 2026-12-01).
// Each pattern matches a task title from taskEngine.ts; anything else
// (a planting headline, a reminder the person wrote) keeps its own title
// with a sprout in front.
const TITLE_STYLES: { match: RegExp; title: (crop: string) => string }[] = [
  { match: /^Sow (.+) indoors$/, title: (c) => `🌱 Seed-starting day for your ${c}` },
  { match: /^Start hardening off (.+)$/, title: (c) => `☀️ Your ${c} are ready for some fresh air` },
  { match: /^Transplant (.+) into the garden$/, title: (c) => `🪴 Moving day for your ${c}` },
  { match: /^Fertilize (.+)$/, title: (c) => `🌿 Snack time for your ${c}` },
  { match: /^Sow more (.+)$/, title: (c) => `🌱 Time for another round of ${c}` },
  { match: /^Net your (.+) against birds$/, title: (c) => `🐦 The birds have noticed your ${c}` },
  { match: /^Collect seeds from (.+)$/, title: (c) => `🌻 Save some seeds from your ${c}` },
];

/** A task's lock-screen title and body. */
export function nudgeCopy(task: DailyTask): { title: string; body: string } {
  const detail = firstSentence(task.detail);
  for (const style of TITLE_STYLES) {
    const m = task.title.match(style.match);
    // The title already names the job, so the body goes straight to the how.
    if (m) return { title: style.title(m[1]), body: detail || `${task.title}.` };
  }
  if (task.id.startsWith('plant-')) return { title: `🌱 ${task.title}`, body: detail };
  return { title: `🔔 ${task.title}`, body: detail };
}

function actionNudge(tasks: DailyTask[], fireAt: Date): PlannedNudge {
  const id = `nudge-${dateKey(fireAt)}`;
  if (tasks.length === 1) {
    return { id, fireAt, ...nudgeCopy(tasks[0]) };
  }
  return {
    id,
    fireAt,
    title: `☀️ ${tasks.length} little garden jobs today`,
    body: `${joinNames(tasks.map((t, i) => (i === 0 ? t.title : lowerFirst(t.title))))}.`,
  };
}

/** One line covering the coming week's watering, or null if there's
 * nothing to water (e.g. an empty garden). Short day names fit a
 * notification; the weekly email spells them out (fullDays). */
/** Rain forecast for the 7 days from weekStart (index 0 = weekStart), or
 * null when the snapshot has no forecast or it doesn't line up with the
 * week (a stale snapshot). Shorter than 7 when the forecast ends sooner. */
export function forecastRainForWeek(weather: WeatherSnapshot | null | undefined, weekStart: Date): number[] | null {
  if (!weather?.rainAheadByDayIn || !weather.rainAheadFrom) return null;
  const from = new Date(`${weather.rainAheadFrom}T12:00:00`);
  const start = new Date(weekStart);
  start.setHours(12, 0, 0, 0);
  const offset = Math.round((start.getTime() - from.getTime()) / 86400000);
  if (offset < 0 || offset > 2) return null;
  return weather.rainAheadByDayIn.slice(offset);
}

/** A day with this much rain forecast (or the day before it) needs no watering. */
const RAINY_DAY_IN = 0.25;
/** Forecast rain this big counts as the week's water on its own. */
const SOAKING_WEEK_IN = 0.5;

export function weeklyWateringLine(profile: GardenProfile, weekStart: Date, fullDays = false): string | null {
  const parts: string[] = [];
  // Rain on the way counts toward the week's water, plus what's still in
  // the soil from the last few days. Without a forecast, the plan uses the
  // past week's rain as before.
  const ahead = forecastRainForWeek(profile.weather, weekStart);
  const aheadIn = ahead ? ahead.reduce((a, b) => a + b, 0) : 0;
  const weather: WeatherSnapshot | undefined = ahead && profile.weather
    ? { ...profile.weather, rainWeekIn: aheadIn + (profile.weather.rainLast3DaysIn ?? 0) }
    : profile.weather ?? undefined;
  const result = computeSchedule({
    crops: plantedBedCrops(profile, weekStart),
    sun: profile.sun,
    bedWidthFt: profile.bedWidthFt,
    bedLengthFt: profile.bedLengthFt,
    method: profile.method,
    lineSpacingIn: profile.lineSpacingIn,
    emitterSpacingIn: profile.emitterSpacingIn,
    emitterGph: profile.emitterGph,
    weather,
  });
  let days = wateringDaysOfWeek(result.sessionsPerWeek);
  if (ahead && days.length > 0) {
    // Drop a watering day that gets real rain, or follows a rainy day.
    const offset = (d: number) => (d - weekStart.getDay() + 7) % 7;
    days = days.filter((d) => (ahead[offset(d)] ?? 0) < RAINY_DAY_IN && (offset(d) === 0 || (ahead[offset(d) - 1] ?? 0) < RAINY_DAY_IN));
    const units = profile.units ?? 'imperial';
    // Covered: every watering day is rained on, or the forecast alone is a
    // soaking and it meets the week's need (the schedule bottoms out).
    const covered = days.length === 0 || (aheadIn >= SOAKING_WEEK_IN && result.targetInchesPerWeek <= 0.11);
    if (covered) {
      return `Rain should do the watering for you this week, about ${formatRain(aheadIn, units)} on the way. If it turns dry and warm, check the soil.`;
    }
  }
  if (days.length > 0) {
    parts.push(
      `Water ${joinNames(days.map((d) => (fullDays ? FULL_DAY_NAMES : DAY_NAMES)[d]))}, about ${profile.method === 'hand' ? formatWaterVolume(result.gallonsPerSession, profile.units ?? 'imperial') : `${result.minutesPerSession} min`} each.`
    );
  }

  const treeCrops = new Set<string>();
  for (let i = 0; i < 7; i++) {
    const d = new Date(weekStart);
    d.setDate(d.getDate() + i);
    for (const t of getTreeWateringReminders(profile, d)) treeCrops.add(t.title.replace(/^Water /, ''));
  }
  if (treeCrops.size > 0) {
    parts.push(`Check the soil on your ${joinNames([...treeCrops].map(lowerFirst))} every few days.`);
  }

  return parts.length > 0 ? parts.join(' ') : null;
}

// The drawn icon for each kind of job in the weekly email. Crop jobs
// carry the crop's emoji as their icon key, so they're matched by kind
// instead; anything else (a reminder the person set) uses its own key.
const TASK_KIND_ICON: [string, IconName][] = [
  ['seedstart-', 'sprout'],
  ['seeds-', 'sprout'],
  ['hardenoff-', 'sun'],
  ['transplant-', 'shovel'],
  ['plant-', 'shovel'],
  ['succession-', 'shovel'],
  ['feed-', 'flask'],
  ['net-', 'leaf'],
  ['harvest-', 'basket'],
];

export function taskIcon(task: DailyTask): IconName {
  const kind = TASK_KIND_ICON.find(([prefix]) => task.id.startsWith(prefix));
  return kind ? kind[1] : iconForGlyph(task.icon);
}

export interface WeeklyDigest {
  /** One entry per day that has a job, in order — empty in a quiet week. */
  days: { date: Date; jobs: string[]; icons: IconName[] }[];
  watering: string | null;
}

/** The weekly email's content for the 7 days starting `weekStart`, or null
 * when there's genuinely nothing to say (no jobs and nothing to water), so
 * the digest skips that week rather than sending an empty email. */
export function weeklyDigest(profile: GardenProfile, weekStart: Date, now: Date): WeeklyDigest | null {
  const days: WeeklyDigest['days'] = [];
  for (let i = 0; i < 7; i++) {
    const date = new Date(weekStart.getFullYear(), weekStart.getMonth(), weekStart.getDate() + i, MORNING_HOUR);
    const tasks = nudgeWorthyTasks(profile, date, now);
    // icons lines up with jobs: the drawn icon for each kind of job.
    if (tasks.length > 0) days.push({ date, jobs: tasks.map((t) => t.title), icons: tasks.map(taskIcon) });
  }
  const watering = weeklyWateringLine(profile, weekStart, true);
  if (days.length === 0 && !watering) return null;
  return { days, watering };
}

/** Every notification to schedule from `now` through HORIZON_DAYS out,
 * at most one per calendar day. */
export function planNudges(profile: GardenProfile, now: Date = new Date()): PlannedNudge[] {
  const nudges: PlannedNudge[] = [];
  // One heads-up two weeks before the season's first sowing, for everyone
  // (the guide it points to is free): time to read up and order supplies.
  const firstSowing = firstSeedSowing(profile, now);
  const seedSeasonDay = firstSowing
    ? dateKey(new Date(firstSowing.date.getFullYear(), firstSowing.date.getMonth(), firstSowing.date.getDate() - SEED_SEASON_NUDGE_DAYS))
    : null;
  for (let offset = 1; offset <= HORIZON_DAYS; offset++) {
    const day = new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset, MORNING_HOUR, 0, 0, 0);
    const tasks = nudgeWorthyTasks(profile, day, now);
    if (firstSowing && dateKey(day) === seedSeasonDay) {
      const when = firstSowing.date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
      const seedLine = `Your first seeds go in on ${when}. A good week to gather trays, soil and seeds.`;
      if (tasks.length > 0) {
        const nudge = actionNudge(tasks, day);
        nudge.body = `${nudge.body} Also: seed season starts in 2 weeks.`;
        nudges.push(nudge);
      } else {
        nudges.push({ id: `nudge-${dateKey(day)}`, fireAt: day, title: '🌱 Two weeks until seed season', body: seedLine });
      }
      continue;
    }
    // Someone actually getting the weekly email already has the watering
    // plan in their inbox on Sunday — a push saying the same thing an hour
    // apart is the kind of double nudge this whole file exists to avoid.
    const watering =
      day.getDay() === WEEKLY_SUMMARY_DAY && !profile.emailDigestActive
        ? weeklyWateringLine(profile, nextDay(day))
        : null;

    if (tasks.length > 0) {
      const nudge = actionNudge(tasks, day);
      // Summary day with a real job too: fold the watering line into the
      // morning notification rather than buzzing twice in one day.
      if (watering) nudge.body = `${nudge.body} This week: ${lowerFirst(watering)}`;
      nudges.push(nudge);
    } else if (watering) {
      const fireAt = new Date(day);
      fireAt.setHours(WEEKLY_SUMMARY_HOUR, 0, 0, 0);
      nudges.push({
        id: `nudge-${dateKey(fireAt)}`,
        fireAt,
        title: '💧 Your watering plan for the week',
        body: watering,
      });
    }
  }
  const taken = new Set(nudges.map((n) => dateKey(n.fireAt)));
  return [...nudges, ...planKitchenNudges(profile, now, taken)].sort((a, b) => a.fireAt.getTime() - b.fireAt.getTime());
}

/** "Your tomatoes are almost ready" with the crop's star recipe, a few days
 * before a planted crop's harvest window opens. Guardrails: at most one a
 * week, only Thursday or Saturday morning, never on a day that already has
 * a garden notification (`takenDays`), each crop once, and only for crops
 * actually planted. Off when the person turns off "Harvest and recipe
 * ideas" in Settings. */
export function planKitchenNudges(profile: GardenProfile, now: Date, takenDays: Set<string> = new Set()): PlannedNudge[] {
  if (profile.kitchenRemindersEnabled === false) return [];
  const almost = planAlmostReady(profile, now, takenDays);
  // A week with no "almost ready" crop still gets one harvest nudge when
  // something is already in its picking window (2026-12-16: a garden full
  // of ready greens got no harvest notifications at all, because "almost
  // ready" only fires before a window opens). Saturday morning, the
  // weekend pick, same weekly limit and taken-day rule.
  const weekOf = (d: Date) => dateKey(new Date(d.getFullYear(), d.getMonth(), d.getDate() - d.getDay()));
  const usedWeeks = new Set(almost.map((n) => weekOf(n.fireAt)));
  const out = [...almost];
  const featured = new Set(almost.map((n) => n.recipeCrop));
  for (let offset = 1; offset <= HORIZON_DAYS; offset++) {
    const day = new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset, KITCHEN_HOUR, 0, 0, 0);
    if (day.getDay() !== 6 || takenDays.has(dateKey(day)) || usedWeeks.has(weekOf(day))) continue;
    // Crops not featured yet this plan go first, so each week leads with something new.
    const all = harvestWindowsFor(profile, day).map((w) => w.crop as CropKey);
    if (all.length === 0) continue;
    const ready = [...all.filter((c) => !featured.has(c)), ...all.filter((c) => featured.has(c))];
    const names = ready.map((c) => lowerFirst(cropLabel(c)));
    const list = names.length <= 3 ? joinNames(names) : `${names.slice(0, 2).join(', ')} and ${names.length - 2} more`;
    const recipeCrop = ready.find((c) => !!RECIPE_REMINDERS[c]);
    out.push({
      id: `nudge-kitchen-${dateKey(day)}`,
      fireAt: day,
      title: `🧺 Ready to pick: ${list}`,
      body: recipeCrop ? `A good weekend for a harvest. Tap for a ${lowerFirst(cropLabel(recipeCrop))} recipe.` : 'A good weekend for a harvest.',
      ...(recipeCrop ? { recipeCrop } : {}),
    });
    usedWeeks.add(weekOf(day));
    ready.slice(0, 2).forEach((c) => featured.add(c));
  }
  return out.sort((a, b) => a.fireAt.getTime() - b.fireAt.getTime());
}

/** The "almost ready" reminders (see planKitchenNudges). */
export function planAlmostReady(profile: GardenProfile, now: Date, takenDays: Set<string> = new Set()): PlannedNudge[] {
  const upcoming = profile.crops
    .filter((c): c is CropKey => c !== 'other' && !!RECIPE_REMINDERS[c as CropKey] && effectiveBucket(profile, c as CropKey, now) !== 'w0')
    .map((crop) => ({ crop, start: harvestWindowStart(profile, crop, now) }))
    .filter((x): x is { crop: CropKey; start: Date } => !!x.start && x.start.getTime() > now.getTime());
  if (upcoming.length === 0) return [];

  const out: PlannedNudge[] = [];
  const usedCrops = new Set<CropKey>();
  const usedWeeks = new Set<string>();
  for (let offset = 1; offset <= HORIZON_DAYS; offset++) {
    const day = new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset, KITCHEN_HOUR, 0, 0, 0);
    if (!KITCHEN_DAYS.includes(day.getDay())) continue;
    const key = dateKey(day);
    if (takenDays.has(key)) continue;
    const weekStart = dateKey(new Date(day.getFullYear(), day.getMonth(), day.getDate() - day.getDay()));
    if (usedWeeks.has(weekStart)) continue;
    const dayStart = new Date(day.getFullYear(), day.getMonth(), day.getDate()).getTime();
    const pick = upcoming
      .filter((x) => !usedCrops.has(x.crop))
      .filter((x) => x.start.getTime() >= dayStart && x.start.getTime() - dayStart <= ALMOST_READY_DAYS * 86400000)
      .sort((a, b) => a.start.getTime() - b.start.getTime())[0];
    if (!pick) continue;
    const text = RECIPE_REMINDERS[pick.crop]!;
    out.push({ id: `nudge-kitchen-${key}`, fireAt: day, title: `🧺 ${text.title}`, body: `${text.body} Tap for the recipe.`, recipeCrop: pick.crop });
    usedCrops.add(pick.crop);
    usedWeeks.add(weekStart);
  }
  return out;
}

function nextDay(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1);
}
