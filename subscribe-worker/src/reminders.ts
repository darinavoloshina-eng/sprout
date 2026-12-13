// reminders.ts
// The weekly "your garden this week" email. The app sends a snapshot of
// the garden here (POST /garden) only while the user has that email turned
// on; a cron runs hourly, and for each confirmed garden where it's Sunday
// evening locally, refreshes the weather, works out the week's jobs with
// the app's own engine (../../src/engines — imported directly, so the
// email can never disagree with what the app shows), adds a recipe of the
// week, and sends it through Resend (HTML in emails.ts).
//
// While EMAIL_SENDING_ENABLED is off (see wrangler.toml), everything is
// recorded but nothing is emailed: gardens are stored, but confirmation
// emails wait, digests don't go out, and unconfirmed gardens aren't
// cleaned up. Turning it on sends the waiting confirmations on the next
// cron run, and the weekly digest starts for whoever confirms.
//
// Not the same as the old backend the README describes removing: that one
// keyed profiles by a guessable userId anyone could overwrite. Here the
// app holds a random server-issued token, only its hash is stored, and
// email links carry a separate token that can only confirm/unsubscribe.

import { weeklyDigest } from '../../src/engines/nudgeEngine';
import { activeSeedStartPlan, firstSeedSowing } from '../../src/engines/taskEngine';
import { parseMonthDay } from '../../src/engines/plantingGuide';
import { cropLabel } from '../../src/cropMeta';
import { fetchWeather } from '../../src/api/weather';
import type { GardenProfile } from '../../src/types';
import { confirmEmail, digestEmail, seedStartEmail, soilEmail, type EmailRecipe } from './emails';
import { SUNDAY_SUPPERS, supperFor } from '../../src/content/sundaySuppers';

export interface Env {
  DB: D1Database;
  RESEND_API_KEY: string;
  /** "GardenWise <garden@send.gardenwise.io>" */
  EMAIL_FROM: string;
  EMAIL_REPLY_TO: string;
  WORKER_URL: string;
  EMAIL_SENDING_ENABLED: string;
  /** Secret for POST /test-email; unset means the route is off. */
  TEST_TOKEN?: string;
}

export function sendingEnabled(env: Env): boolean {
  return env.EMAIL_SENDING_ENABLED === 'true';
}

interface GardenRow {
  id: string;
  link_token: string;
  email: string;
  timezone: string;
  profile_json: string;
  confirmed_at: string | null;
  confirm_sent_at: string | null;
  last_digest_week: string | null;
  seed_email_for?: string | null;
  soil_email_for?: string | null;
  updated_at: string;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
// Local hour on Sunday from which the digest goes out: the morning, so
// there's the whole day to shop for the supper (moved from 5 PM on
// 2026-12-13). Anything later that day still sends (the cron is hourly and
// may skip a beat); the last_digest_week guard keeps it to one.
const DIGEST_HOUR = 9;
// The seed starting and soil building emails go out on a Wednesday
// morning, so they never land on top of the Sunday email.
const GUIDE_WEEKDAY = 'Wed';
const GUIDE_HOUR = 9;
// Seed starting: when the first indoor sowing is this many days out
// (wide enough that every garden hits one Wednesday in it, and someone
// who signs up late still gets it a week ahead).
const SEED_EMAIL_DAYS = [6, 21];
// Soil building: this many days before the last spring frost.
const SOIL_EMAIL_DAYS = [14, 42];
// The confirmation email is the one thing that goes to an unverified
// address, so it's the abuse surface — at most one per address per day.
const CONFIRM_COOLDOWN_MS = 24 * 60 * 60 * 1000;
// Gardens whose owner never clicked confirm are dropped this long after
// the confirmation email went out.
const UNCONFIRMED_TTL_MS = 14 * 24 * 60 * 60 * 1000;

function randomToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

async function sha256(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

function bearer(request: Request): string | null {
  const m = (request.headers.get('Authorization') ?? '').match(/^Bearer (.+)$/);
  return m ? m[1] : null;
}

function isValidTimezone(tz: string): boolean {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

/** Only what the engine needs to work out the week. Photos are local file
 * paths that mean nothing here, notes are personal and unused, and the
 * email lives in its own column. */
function stripProfile(raw: unknown): GardenProfile | null {
  if (!raw || typeof raw !== 'object') return null;
  const p = raw as GardenProfile;
  if (!Array.isArray(p.crops) || typeof p.sun !== 'string') return null;
  const { photos: _photos, notes: _notes, email: _email, emailOptIn: _optIn, ...rest } = p;
  return rest as GardenProfile;
}

async function sendEmail(
  env: Env,
  to: string,
  mail: { subject: string; html: string; text: string },
  unsubscribeUrl?: string,
) {
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${env.RESEND_API_KEY}` },
    body: JSON.stringify({
      from: env.EMAIL_FROM,
      to: [to],
      reply_to: env.EMAIL_REPLY_TO || undefined,
      subject: mail.subject,
      html: mail.html,
      text: mail.text,
      // Gmail and Yahoo show their own "Unsubscribe" button from these,
      // and expect them from anyone sending regularly. The POST form on
      // /unsubscribe handles the one-click request.
      headers: unsubscribeUrl
        ? { 'List-Unsubscribe': `<${unsubscribeUrl}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' }
        : undefined,
    }),
  });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`Resend ${res.status}: ${text.slice(0, 200)}`);
  }
}

/** Returns true when the garden ends up confirmed without an email (the
 * address was already confirmed from another device). */
async function maybeSendConfirmation(env: Env, gardenId: string, email: string, linkToken: string): Promise<boolean> {
  if (!sendingEnabled(env)) return false;
  // Same person, second device (an iPad next to their iPhone): they've
  // already proven they own this address, so don't make them do it again.
  const alreadyConfirmed = await env.DB.prepare(
    'SELECT 1 FROM gardens WHERE email = ? AND confirmed_at IS NOT NULL AND id != ? LIMIT 1'
  )
    .bind(email, gardenId)
    .first();
  if (alreadyConfirmed) {
    await env.DB.prepare('UPDATE gardens SET confirmed_at = ? WHERE id = ?').bind(new Date().toISOString(), gardenId).run();
    return true;
  }
  const cutoff = new Date(Date.now() - CONFIRM_COOLDOWN_MS).toISOString();
  const recent = await env.DB.prepare('SELECT 1 FROM gardens WHERE email = ? AND confirm_sent_at > ? LIMIT 1')
    .bind(email, cutoff)
    .first();
  if (recent) {
    // A welcome email is already in their inbox (sent for another of their
    // gardens). Mark this one too, so the hourly backlog doesn't send them
    // a second welcome tomorrow; tapping that email's button confirms it.
    await env.DB.prepare('UPDATE gardens SET confirm_sent_at = ? WHERE id = ? AND confirm_sent_at IS NULL').bind(new Date().toISOString(), gardenId).run();
    return false;
  }
  await sendEmail(env, email, confirmEmail(`${env.WORKER_URL}/confirm?t=${encodeURIComponent(linkToken)}`));
  await env.DB.prepare('UPDATE gardens SET confirm_sent_at = ? WHERE id = ?').bind(new Date().toISOString(), gardenId).run();
  return false;
}

/** POST /garden — create or update this phone's garden. Returns the write
 * token on create; the app stores it and sends it on every later call. */
export async function handleSyncGarden(request: Request, env: Env): Promise<Response> {
  let body: { email?: unknown; timezone?: unknown; profile?: unknown };
  try {
    body = await request.json();
  } catch {
    return json({ ok: false, error: 'Invalid JSON' }, 400);
  }
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  const timezone = typeof body.timezone === 'string' ? body.timezone : '';
  const profile = stripProfile(body.profile);
  if (!EMAIL_RE.test(email)) return json({ ok: false, error: 'Invalid email' }, 400);
  if (!isValidTimezone(timezone)) return json({ ok: false, error: 'Invalid timezone' }, 400);
  if (!profile) return json({ ok: false, error: 'Invalid garden' }, 400);
  const profileJson = JSON.stringify(profile);
  if (profileJson.length > 200_000) return json({ ok: false, error: 'Garden too large' }, 413);

  const now = new Date().toISOString();
  const token = bearer(request);

  if (token) {
    const row = await env.DB.prepare('SELECT id, email, link_token, confirmed_at FROM gardens WHERE token_hash = ?')
      .bind(await sha256(token))
      .first<Pick<GardenRow, 'id' | 'email' | 'link_token' | 'confirmed_at'>>();
    if (!row) return json({ ok: false, error: 'Unknown garden' }, 404);
    const emailChanged = row.email !== email;
    // A new address has to be confirmed again — otherwise one confirmed
    // garden could be pointed at anyone's inbox.
    await env.DB.prepare(
      `UPDATE gardens SET email = ?, timezone = ?, profile_json = ?, updated_at = ?,
         confirmed_at = CASE WHEN ? THEN NULL ELSE confirmed_at END,
         confirm_sent_at = CASE WHEN ? THEN NULL ELSE confirm_sent_at END,
         unsubscribed_at = NULL
       WHERE id = ?`
    )
      .bind(email, timezone, profileJson, now, emailChanged ? 1 : 0, emailChanged ? 1 : 0, row.id)
      .run();
    let confirmed = !!row.confirmed_at && !emailChanged;
    if (!confirmed) confirmed = await maybeSendConfirmation(env, row.id, email, row.link_token).catch(() => false);
    return json({ ok: true, confirmed, sending: sendingEnabled(env) });
  }

  const id = crypto.randomUUID();
  const newToken = randomToken();
  const linkToken = randomToken();
  await env.DB.prepare(
    `INSERT INTO gardens (id, token_hash, link_token, email, timezone, profile_json, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  )
    .bind(id, await sha256(newToken), linkToken, email, timezone, profileJson, now, now)
    .run();
  const confirmed = await maybeSendConfirmation(env, id, email, linkToken).catch(() => false);
  return json({ ok: true, token: newToken, confirmed, sending: sendingEnabled(env) });
}

/** DELETE /garden — the app turned the email off, or deleted everything. */
export async function handleDeleteGarden(request: Request, env: Env): Promise<Response> {
  const token = bearer(request);
  if (!token) return json({ ok: false, error: 'Missing token' }, 401);
  await env.DB.prepare('DELETE FROM gardens WHERE token_hash = ?').bind(await sha256(token)).run();
  return json({ ok: true });
}

/** /confirm?t= and /unsubscribe?t= — the links in emails. A GET only
 * shows a button; the change happens on the POST it submits. Corporate
 * mail scanners prefetch every link in an email, and if a GET did the
 * work, they'd confirm addresses nobody confirmed and unsubscribe people
 * who never clicked. */
export async function handleEmailLink(request: Request, url: URL, env: Env): Promise<Response> {
  const t = url.searchParams.get('t') ?? '';
  const confirming = url.pathname === '/confirm';
  if (request.method !== 'POST') {
    return confirming
      ? page('Start your Sunday garden email', 'Every Sunday morning: what your garden needs that week, and a Sunday supper to cook that night.', 'Yes, send it')
      : page('Unsubscribe?', 'You’ll stop getting GardenWise emails.', 'Unsubscribe');
  }
  const now = new Date().toISOString();
  if (confirming) {
    // Every garden on this address, not just the one this link was for:
    // they've proven the address is theirs (a second device, or signing up
    // again, makes another row).
    const res = await env.DB.prepare(
      'UPDATE gardens SET confirmed_at = COALESCE(confirmed_at, ?), unsubscribed_at = NULL WHERE email = (SELECT email FROM gardens WHERE link_token = ?)'
    )
      .bind(now, t)
      .run();
    return res.meta.changes
      ? page('You’re in!', 'Your first Sunday garden email arrives this Sunday morning. See you then.')
      : page('Link expired', 'Turn the weekly email off and on again in GardenWise’s Settings to get a fresh link.');
  }
  // By address, not just this device's garden — one unsubscribe link
  // should stop the email, however many devices signed up.
  await env.DB.prepare(
    'UPDATE gardens SET unsubscribed_at = ? WHERE email = (SELECT email FROM gardens WHERE link_token = ?)'
  )
    .bind(now, t)
    .run();
  return page('Unsubscribed', 'You won’t get the weekly garden email any more. You can turn it back on any time in GardenWise’s Settings.');
}

/** Local date parts for `instant` in `timezone`. */
function localParts(instant: Date, timezone: string) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', {
      timeZone: timezone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      weekday: 'short',
      hour: '2-digit',
      hourCycle: 'h23',
    })
      .formatToParts(instant)
      .map((p) => [p.type, p.value])
  );
  return {
    year: Number(parts.year),
    month: Number(parts.month),
    day: Number(parts.day),
    weekday: parts.weekday as string,
    hour: Number(parts.hour),
  };
}

const DAY_LABEL = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTH_LABEL = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

async function sendDigest(
  env: Env,
  row: GardenRow,
  weekKey: string | null,
  local: ReturnType<typeof localParts>,
  subjectPrefix = '',
  recipeOverride?: EmailRecipe,
) {
  const profile = JSON.parse(row.profile_json) as GardenProfile;
  if (profile.location) {
    profile.weather = await fetchWeather(profile.location.lat, profile.location.lon).catch(() => profile.weather);
  }
  // Workers run in UTC, and the engine reads dates with local getters
  // (getDate, getDay). Building "now" and the week from the user's local
  // calendar date at UTC noon makes those getters return the user's own
  // day, which is what the week's jobs are keyed to.
  const now = new Date(Date.UTC(local.year, local.month - 1, local.day, 12));
  const weekStart = new Date(Date.UTC(local.year, local.month - 1, local.day + 1, 12));
  const digest = weeklyDigest(profile, weekStart, now);
  // Tonight's Sunday supper (the same for everyone). These are written for
  // the email only and never come from the app's recipes, so a Sunday with
  // none written goes out without a supper (2026-12-13).
  const sunday = `${local.year}-${String(local.month).padStart(2, '0')}-${String(local.day).padStart(2, '0')}`;
  const recipe = recipeOverride ?? supperFor(sunday);
  // Sent every week, quiet ones included: the recipe is worth opening for
  // on its own, and a steady Sunday email is what keeps people coming back.
  if (digest || recipe) {
    const weekEnd = new Date(weekStart.getTime() + 7 * 86400000);
    const sowing = firstSeedSowing(profile, now);
    const seedSeason =
      sowing && sowing.date >= weekEnd && sowing.date.getTime() - weekStart.getTime() < 8 * 7 * 86400000
        ? `your first seeds go in on ${MONTH_LABEL[sowing.date.getMonth()]} ${sowing.date.getDate()} (${cropLabel(sowing.crop).toLowerCase()}).`
        : null;
    const unsubscribeUrl = `${env.WORKER_URL}/unsubscribe?t=${encodeURIComponent(row.link_token)}`;
    const mail = digestEmail({
      weekOf: `${MONTH_LABEL[weekStart.getMonth()]} ${weekStart.getDate()}`,
      days: (digest?.days ?? []).map((d) => ({ day: DAY_LABEL[d.date.getDay()], jobs: d.jobs, icons: d.icons })),
      watering: digest?.watering ?? null,
      seedSeason: seedSeason ? seedSeason[0].toUpperCase() + seedSeason.slice(1) : null,
      recipe,
      recipeFromGarden: !!recipe && profile.crops.includes(recipe.crop),
      unsubscribeUrl,
    });
    await sendEmail(env, row.email, { ...mail, subject: subjectPrefix + mail.subject }, unsubscribeUrl);
  }
  if (weekKey === null) return; // a test send, not this week's real one
  // Recorded even for a quiet week with nothing sent, so the next hourly
  // run doesn't re-check this garden all evening.
  await env.DB.prepare('UPDATE gardens SET last_digest_week = ? WHERE id = ?').bind(weekKey, row.id).run();
}

const MONTH_FULL = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const daysBetween = (from: Date, to: Date) => Math.round((to.getTime() - from.getTime()) / 86400000);

type GuideKind = 'seed' | 'soil';

/** The seed starting or soil building email this garden is due this week,
 * if any, with the date it's for (stored so it's sent once a season).
 * With `force`, the timing window is ignored (test sends). */
function guideEmailFor(
  env: Env,
  row: GardenRow,
  profile: GardenProfile,
  now: Date,
  kind: GuideKind,
  force = false,
): { key: string; mail: { subject: string; html: string; text: string }; unsubscribeUrl: string } | null {
  const unsubscribeUrl = `${env.WORKER_URL}/unsubscribe?t=${encodeURIComponent(row.link_token)}`;
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 12);
  if (kind === 'seed') {
    const first = firstSeedSowing(profile, now);
    if (!first && force) {
      // A test send for a garden with nothing to start from seed: sample dates.
      const mail = seedStartEmail({
        firstDate: 'Monday, January 26',
        firstCrop: 'onions',
        crops: [{ name: 'Onions', date: 'Jan 26' }, { name: 'Peppers', date: 'Feb 9' }, { name: 'Tomatoes', date: 'Feb 23' }],
        unsubscribeUrl,
      });
      return { key: 'sample', mail, unsubscribeUrl };
    }
    if (!first) return null;
    const days = daysBetween(today, first.date);
    if (!force && (days < SEED_EMAIL_DAYS[0] || days > SEED_EMAIL_DAYS[1])) return null;
    const key = ymd(first.date);
    if (!force && row.seed_email_for === key) return null;
    const crops = profile.crops
      .map((crop) => ({ crop, plan: activeSeedStartPlan(profile, crop, now) }))
      .filter((c) => c.plan && c.plan.startIndoors.getTime() >= today.getTime() - 86400000)
      .sort((a, b) => a.plan!.startIndoors.getTime() - b.plan!.startIndoors.getTime())
      .map((c) => ({ name: cropLabel(c.crop), date: `${MONTH_LABEL[c.plan!.startIndoors.getMonth()]} ${c.plan!.startIndoors.getDate()}` }));
    const mail = seedStartEmail({
      firstDate: `${DAY_LABEL[first.date.getDay()]}, ${MONTH_FULL[first.date.getMonth()]} ${first.date.getDate()}`,
      firstCrop: cropLabel(first.crop).toLowerCase(),
      crops,
      unsubscribeUrl,
    });
    return { key, mail, unsubscribeUrl };
  }
  const md = profile.frostDates?.lastFrostMonthDay;
  if (!md || !profile.crops.some((c) => c !== 'other')) return null;
  let lastFrost = parseMonthDay(md, today.getFullYear());
  if (lastFrost.getTime() < today.getTime()) lastFrost = parseMonthDay(md, today.getFullYear() + 1);
  const days = daysBetween(today, lastFrost);
  if (!force && (days < SOIL_EMAIL_DAYS[0] || days > SOIL_EMAIL_DAYS[1])) return null;
  const key = ymd(lastFrost);
  if (!force && row.soil_email_for === key) return null;
  const mail = soilEmail({ lastFrost: `${MONTH_FULL[lastFrost.getMonth()]} ${lastFrost.getDate()}`, unsubscribeUrl });
  return { key, mail, unsubscribeUrl };
}

/** Wednesday morning: at most one guide email per garden per week, seed
 * starting first when both are due (soil follows the next Wednesday). */
async function maybeSendGuide(env: Env, row: GardenRow, local: ReturnType<typeof localParts>): Promise<void> {
  const profile = JSON.parse(row.profile_json) as GardenProfile;
  const now = new Date(Date.UTC(local.year, local.month - 1, local.day, 12));
  for (const kind of ['seed', 'soil'] as GuideKind[]) {
    const due = guideEmailFor(env, row, profile, now, kind);
    if (!due) continue;
    await sendEmail(env, row.email, due.mail, due.unsubscribeUrl);
    await env.DB.prepare(`UPDATE gardens SET ${kind === 'seed' ? 'seed_email_for' : 'soil_email_for'} = ? WHERE id = ?`)
      .bind(due.key, row.id)
      .run();
    return;
  }
}

/** POST /test-email — sends this week's Sunday email (and the
 * confirmation email) for an address that already has a garden here, so
 * the emails can be checked in a real inbox before sending is switched
 * on. Works while sending is off. Locked by the TEST_TOKEN secret, and
 * only ever emails an address that signed up itself. Marks nothing. */
export async function handleTestEmail(request: Request, env: Env): Promise<Response> {
  if (!env.TEST_TOKEN || bearer(request) !== env.TEST_TOKEN) return json({ ok: false }, 404);
  const email = (new URL(request.url).searchParams.get('to') ?? '').trim().toLowerCase();
  const row = await env.DB.prepare(
    `SELECT id, link_token, email, timezone, profile_json, confirmed_at, confirm_sent_at, last_digest_week, seed_email_for, soil_email_for, updated_at
     FROM gardens WHERE email = ? ORDER BY updated_at DESC LIMIT 1`
  )
    .bind(email)
    .first<GardenRow>();
  if (!row) return json({ ok: false, error: 'No garden for that address' }, 404);
  // A different tag on every test send, so Gmail starts a new conversation
  // each time instead of folding the repeat behind a "...".
  const tag = `[Test ${new Date().toISOString().slice(11, 19)}] `;
  // ?kind=seed or ?kind=soil sends that guide email instead, whatever the date.
  const kind = new URL(request.url).searchParams.get('kind');
  if (kind === 'seed' || kind === 'soil') {
    const local = localParts(new Date(), row.timezone);
    const due = guideEmailFor(env, row, JSON.parse(row.profile_json) as GardenProfile, new Date(Date.UTC(local.year, local.month - 1, local.day, 12)), kind, true);
    if (!due) return json({ ok: false, error: `No ${kind} email for this garden` }, 404);
    await sendEmail(env, row.email, { ...due.mail, subject: tag + due.mail.subject }, due.unsubscribeUrl);
    return json({ ok: true, kind });
  }
  await sendEmail(env, row.email, { ...confirmEmail(`${env.WORKER_URL}/confirm?t=test`), subject: `${tag}Welcome! One tap to start your Sunday garden email` });
  // ?supper=<id> picks a Sunday supper to preview; without it, a random
  // one whose copy is finished (no [placeholder] lines).
  const wanted = new URL(request.url).searchParams.get('supper');
  const ready = SUNDAY_SUPPERS.filter((r) => !r.family?.startsWith('['));
  const supper = wanted
    ? SUNDAY_SUPPERS.find((r) => r.id === wanted)
    : ready[Math.floor(Math.random() * ready.length)];
  await sendDigest(env, row, null, localParts(new Date(), row.timezone), tag, supper);
  return json({ ok: true, supper: supper?.id ?? null });
}

/** Hourly cron. */
export async function runScheduled(env: Env): Promise<void> {
  if (!sendingEnabled(env)) return;

  // Gardens that signed up while sending was paused have never had a
  // confirmation email. Capped per run to stay well inside Resend's daily
  // limit; the rest go out over the next few hours.
  const { results: pending } = await env.DB.prepare(
    `SELECT id, email, link_token FROM gardens
     WHERE confirmed_at IS NULL AND confirm_sent_at IS NULL AND unsubscribed_at IS NULL LIMIT 40`
  ).all<Pick<GardenRow, 'id' | 'email' | 'link_token'>>();
  for (const row of pending) {
    await maybeSendConfirmation(env, row.id, row.email, row.link_token).catch((e) =>
      console.error(`confirmation failed for ${row.id}`, e)
    );
  }

  const unconfirmedCutoff = new Date(Date.now() - UNCONFIRMED_TTL_MS).toISOString();
  await env.DB.prepare('DELETE FROM gardens WHERE confirmed_at IS NULL AND confirm_sent_at < ?').bind(unconfirmedCutoff).run();

  const { results } = await env.DB.prepare(
    `SELECT id, link_token, email, timezone, profile_json, confirmed_at, confirm_sent_at, last_digest_week, seed_email_for, soil_email_for, updated_at
     FROM gardens WHERE confirmed_at IS NOT NULL AND unsubscribed_at IS NULL`
  ).all<GardenRow>();

  // One digest per inbox, not per device: someone with GardenWise on two
  // devices gets the garden they touched most recently.
  const { results: newest } = await env.DB.prepare(
    `SELECT email, MAX(updated_at) AS updated_at FROM gardens
     WHERE confirmed_at IS NOT NULL AND unsubscribed_at IS NULL GROUP BY email`
  ).all<{ email: string; updated_at: string }>();
  const newestByEmail = new Map(newest.map((r) => [r.email, r.updated_at]));

  const instant = new Date();
  for (const row of results) {
    if (newestByEmail.get(row.email) !== row.updated_at) continue;
    const local = localParts(instant, row.timezone);
    if (local.weekday === GUIDE_WEEKDAY && local.hour >= GUIDE_HOUR) {
      await maybeSendGuide(env, row, local).catch((e) => console.error(`guide email failed for ${row.id}`, e));
      continue;
    }
    if (local.weekday !== 'Sun' || local.hour < DIGEST_HOUR) continue;
    const weekKey = `${local.year}-${String(local.month).padStart(2, '0')}-${String(local.day).padStart(2, '0')}`;
    if (row.last_digest_week === weekKey) continue;
    try {
      await sendDigest(env, row, weekKey, local);
    } catch (e) {
      // Leave last_digest_week alone so the next hourly run retries.
      console.error(`digest failed for ${row.id}`, e);
    }
  }
}

export function corsHeaders(): Record<string, string> {
  return {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'POST, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
  };
}

export function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...corsHeaders() },
  });
}

function page(title: string, message: string, button?: string): Response {
  // A bare form posts back to the same URL, token and all.
  const form = button ? `<form method="post"><button type="submit">${button}</button></form>` : '';
  const html = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title} · GardenWise</title>
<style>body{font-family:-apple-system,system-ui,sans-serif;background:#f6f1e7;color:#23302a;display:flex;min-height:100vh;align-items:center;justify-content:center;margin:0;padding:24px}main{max-width:420px;text-align:center}h1{font-size:24px;color:#2f4a3a}p{line-height:1.5}button{font:inherit;font-weight:600;background:#2f4a3a;color:#fff;border:0;border-radius:999px;padding:12px 28px;cursor:pointer}</style>
</head><body><main><h1>${title}</h1><p>${message}</p>${form}</main></body></html>`;
  return new Response(html, { headers: { 'Content-Type': 'text/html; charset=utf-8' } });
}
