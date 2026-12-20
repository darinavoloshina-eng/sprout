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
import { calendarEmail, calendarPageEmail, type CalendarEvent, confirmEmail, digestEmail, welcomeEmail, organizeEmail, seedStartEmail, soilEmail, type EmailRecipe } from './emails';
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
  organize_email_for?: string | null;
  created_at?: string;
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
// At most one welcome email per address per day (someone toggling the
// email on and off, or a second device).
const CONFIRM_COOLDOWN_MS = 24 * 60 * 60 * 1000;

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

export async function sendEmail(
  env: Env,
  to: string,
  mail: { subject: string; html: string; text: string; attachments?: { filename: string; path: string }[] },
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
      // Resend fetches each file from its URL and attaches it.
      attachments: mail.attachments,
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

const CALENDAR_RESEND_MS = 2 * 60 * 1000;

/** Returns true when the garden ends up confirmed without an email (the
 * address was already confirmed from another device). */
/** With `calendar` (the website's print gate), the email is the calendar
 * itself: its print button confirms and opens the printable page. */
async function maybeSendConfirmation(
  env: Env, gardenId: string, email: string, linkToken: string, web = false,
  calendar?: { place: string; events: CalendarEvent[]; year: number; url: string; mail?: CalendarMail },
): Promise<boolean> {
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
    // gardens): they're in, just don't welcome them twice.
    const now = new Date().toISOString();
    await env.DB.prepare('UPDATE gardens SET confirm_sent_at = COALESCE(confirm_sent_at, ?), confirmed_at = COALESCE(confirmed_at, ?) WHERE id = ?').bind(now, now, gardenId).run();
    return true;
  }
  const confirmUrl = `${env.WORKER_URL}/confirm?t=${encodeURIComponent(linkToken)}`;
  if (calendar) {
    // Asking for the calendar is the opt-in (the form says so): they're on
    // the list from here, and every email carries an unsubscribe link.
    const unsubscribeUrl = `${env.WORKER_URL}/unsubscribe?t=${encodeURIComponent(linkToken)}`;
    await sendEmail(env, email, calendar.mail ? calendar.mail(unsubscribeUrl, gardenId) : calendarEmail(calendar.url, calendar.place, calendar.events, calendar.year, unsubscribeUrl), unsubscribeUrl);
    const now = new Date().toISOString();
    await env.DB.prepare('UPDATE gardens SET confirm_sent_at = ?, confirmed_at = COALESCE(confirmed_at, ?) WHERE id = ?').bind(now, now, gardenId).run();
    return true;
  }
  // Giving an address is the opt-in (decided 2026-12-16): no confirm step,
  // just a welcome, and every email carries an unsubscribe link.
  void confirmUrl; void web;
  const unsubscribeUrl = `${env.WORKER_URL}/unsubscribe?t=${encodeURIComponent(linkToken)}`;
  await sendEmail(env, email, welcomeEmail(unsubscribeUrl), unsubscribeUrl);
  const now = new Date().toISOString();
  await env.DB.prepare('UPDATE gardens SET confirm_sent_at = ?, confirmed_at = COALESCE(confirmed_at, ?) WHERE id = ?').bind(now, now, gardenId).run();
  return true;
}

/** The calculator opened on this garden's spot (to about a mile), with
 * printing unlocked: where the calendar email and the January email go. */
function calendarUrlFor(profile: GardenProfile | null): string {
  const base = 'https://gardenwise.io/seed-starting-calculator/';
  const loc = profile?.location;
  if (!loc || typeof loc.lat !== 'number' || typeof loc.lon !== 'number') return `${base}?cal=1`;
  return `${base}?ll=${loc.lat.toFixed(2)},${loc.lon.toFixed(2)}&cal=1&print=1`;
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

const MONTH_DAY_RE = /^(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
const CROP_RE = /^[a-z]{2,20}$/;

/** POST /calculator — the website's seed-starting calculator
 * (gardenwise.io/seed-starting-calculator) asking for reminders. Makes a
 * garden like the app's, with nothing planted yet, so the same seed
 * starting, soil and Sunday emails follow, after the usual confirmation.
 * Someone already on the list (from the app, or a second try) is left as
 * is: their app garden stays the one their emails are about. */
export async function handleCalculatorSignup(request: Request, env: Env): Promise<Response> {
  let body: { email?: unknown; timezone?: unknown; place?: unknown; lat?: unknown; lon?: unknown; frost?: unknown; crops?: unknown; calendar?: unknown; events?: unknown; source?: unknown; slug?: unknown; utm?: unknown };
  try {
    body = await request.json();
  } catch {
    return json({ ok: false, error: 'Invalid JSON' }, 400);
  }
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  const timezone = typeof body.timezone === 'string' ? body.timezone : '';
  const place = typeof body.place === 'string' ? body.place.slice(0, 80) : '';
  const lat = typeof body.lat === 'number' && Math.abs(body.lat) <= 90 ? body.lat : null;
  const lon = typeof body.lon === 'number' && Math.abs(body.lon) <= 180 ? body.lon : null;
  const f = (body.frost ?? {}) as Record<string, unknown>;
  const last = typeof f.last === 'string' && MONTH_DAY_RE.test(f.last) ? f.last : null;
  const first = typeof f.first === 'string' && MONTH_DAY_RE.test(f.first) ? f.first : null;
  const warm = typeof f.warm === 'string' && MONTH_DAY_RE.test(f.warm) ? f.warm : undefined;
  const crops = Array.isArray(body.crops) ? [...new Set(body.crops.filter((c): c is string => typeof c === 'string' && CROP_RE.test(c)))].slice(0, 40) : [];
  if (!EMAIL_RE.test(email)) return json({ ok: false, error: 'Invalid email' }, 400);
  if (!isValidTimezone(timezone)) return json({ ok: false, error: 'Invalid timezone' }, 400);
  if (lat == null || lon == null || !last || !crops.length) return json({ ok: false, error: 'Invalid garden' }, 400);

  // The print button's gate: the calendar is emailed, and its button
  // confirms the address.
  const calendar = body.calendar === true;
  // The calendar's dates, worked out on the page: [YYYY-MM-DD, kind, crop].
  const events: CalendarEvent[] = Array.isArray(body.events)
    ? body.events
        .filter(
          (e): e is CalendarEvent =>
            Array.isArray(e) && typeof e[0] === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(e[0]) &&
            (e[1] === 'indoor' || e[1] === 'plant' || e[1] === 'sow') && typeof e[2] === 'string' && /^[a-z][a-z ,'-]{1,29}$/.test(e[2]),
        )
        .slice(0, 80)
    : [];
  if (calendar && !events.length) return json({ ok: false, error: 'Invalid calendar' }, 400);
  // The email's button: their calendar, ready to print (they're opted in
  // already, so no confirm step in between).
  const printUrl = `https://gardenwise.io/seed-starting-calculator/?ll=${lat.toFixed(2)},${lon.toFixed(2)}&cal=1&print=1`;
  const calendarYear = Number(events.map((e) => e[0].slice(0, 4)).sort().pop() ?? new Date().getFullYear());
  // gardenwise.io/calendar (the ad landing page) sends its own short email,
  // with the city's PDF attached, and counts opens and clicks by ad.
  const slug = body.source === 'calendar-page' && typeof body.slug === 'string' && /^[a-z0-9-]{3,60}$/.test(body.slug) ? body.slug : '';
  const utm = trackingTags(body.utm);
  const pageMail: CalendarMail | undefined = slug && calendar
    ? (unsubscribeUrl, gardenId) => {
        const click = (e: string, to: string) => `${env.WORKER_URL}/c?e=${e}&${utm.query}&u=${encodeURIComponent(to)}`;
        const mail = calendarPageEmail({
          place,
          year: calendarYear,
          printUrl: click('print', printUrl),
          appUrl: click('app', 'https://apps.apple.com/app/apple-store/id6817450373?pt=129534282&mt=8&ct=calendar-email'),
          openPixel: `${env.WORKER_URL}/o?g=${encodeURIComponent(gardenId)}&${utm.query}`,
          unsubscribeUrl,
        });
        return { ...mail, attachments: [{ filename: `GardenWise planting calendar ${calendarYear}.pdf`, path: `https://gardenwise.io/calendar/pdf/${slug}.pdf` }] };
      }
    : undefined;
  if (pageMail) await logEvent(env, 'email', utm);

  const existing = await env.DB.prepare('SELECT id, link_token FROM gardens WHERE email = ? ORDER BY updated_at DESC LIMIT 1')
    .bind(email)
    .first<Pick<GardenRow, 'id' | 'link_token'>>();
  if (existing) {
    // Already on the list: their garden stays as it is, but someone asking
    // for the calendar gets it by email again.
    if (calendar && sendingEnabled(env)) {
      // They can ask again (lost or deleted the email); a short wait between
      // sends just stops anyone flooding an inbox with it.
      const cutoff = new Date(Date.now() - CALENDAR_RESEND_MS).toISOString();
      const recent = await env.DB.prepare('SELECT 1 FROM gardens WHERE email = ? AND confirm_sent_at > ? LIMIT 1').bind(email, cutoff).first();
      if (!recent) {
        const unsubscribeUrl = `${env.WORKER_URL}/unsubscribe?t=${encodeURIComponent(existing.link_token)}`;
        await sendEmail(env, email, pageMail ? pageMail(unsubscribeUrl, existing.id) : calendarEmail(printUrl, place, events, calendarYear, unsubscribeUrl), unsubscribeUrl).catch((e) => console.error('calendar email failed', e));
        await env.DB.prepare('UPDATE gardens SET confirm_sent_at = ? WHERE id = ?').bind(new Date().toISOString(), existing.id).run();
      }
      // Asking for the calendar again is opting in again.
      await env.DB.prepare('UPDATE gardens SET confirmed_at = COALESCE(confirmed_at, ?), unsubscribed_at = NULL WHERE email = ?')
        .bind(new Date().toISOString(), email).run();
    }
    return json({ ok: true, already: true });
  }

  const now = new Date().toISOString();
  const profile = {
    schemaVersion: 1,
    origin: 'calculator',
    crops,
    plantedWeeks: Object.fromEntries(crops.map((c) => [c, 'w0'])),
    sun: 'full',
    bedWidthFt: 4,
    bedLengthFt: 8,
    method: 'hand',
    location: { lat, lon, label: place },
    weather: null,
    weatherFetchedAt: null,
    scheduledReminders: [],
    notificationsEnabled: false,
    savedAt: now,
    frostDates: {
      lastFrostMonthDay: last,
      firstFrostMonthDay: first,
      isNorthernHemisphere: lat >= 0,
      fetchedAt: now,
      method: 3,
      latitude: lat,
      ...(warm ? { warmNightsMonthDay: warm } : {}),
    },
  } as unknown as GardenProfile;
  const id = crypto.randomUUID();
  const linkToken = randomToken();
  await env.DB.prepare(
    `INSERT INTO gardens (id, token_hash, link_token, email, timezone, profile_json, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  )
    // Nobody can edit this garden later (the website keeps no token), so
    // its write token is thrown away.
    .bind(id, await sha256(randomToken()), linkToken, email, timezone, JSON.stringify(profile), now, now)
    .run();
  const confirmed = await maybeSendConfirmation(env, id, email, linkToken, true, calendar ? { place, events, year: calendarYear, url: printUrl, mail: pageMail } : undefined).catch(() => false);
  return json({ ok: true, confirmed });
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
  const calendar = confirming && url.searchParams.get('cal') === '1';
  if (request.method !== 'POST') {
    // Opens straight away in a browser (the script submits the form); mail
    // scanners that prefetch links don't run scripts, so they never confirm.
    if (calendar) return page('Opening your calendar\u2026', 'One moment. If nothing happens, tap below.', 'Open my calendar', true);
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
    if (calendar && res.meta.changes) {
      const row = await env.DB.prepare('SELECT profile_json FROM gardens WHERE link_token = ?').bind(t).first<{ profile_json: string }>();
      let profile: GardenProfile | null = null;
      try { profile = row ? (JSON.parse(row.profile_json) as GardenProfile) : null; } catch { profile = null; }
      return Response.redirect(calendarUrlFor(profile), 303);
    }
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
      web: profile.origin === 'calculator',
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

type GuideKind = 'seed' | 'soil' | 'organize';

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
): { key: string; mail: { subject: string; html: string; text: string }; unsubscribeUrl: string; seedKey?: string } | null {
  const unsubscribeUrl = `${env.WORKER_URL}/unsubscribe?t=${encodeURIComponent(row.link_token)}`;
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 12);
  if (kind === 'organize') {
    // January, once a year, for any garden with a frost date to make a
    // calendar from.
    if (!profile.frostDates?.lastFrostMonthDay || !profile.location) return null;
    const key = String(today.getFullYear());
    if (!force) {
      // The first Wednesday of January (the second catches a missed run).
      if (today.getMonth() !== 0 || today.getDate() > 14) return null;
      if (row.organize_email_for === key) return null;
      // Someone who signed up in the last two weeks just got their calendar
      // (or their welcome email): no gift email on top of it.
      if (row.created_at && daysBetween(new Date(row.created_at), today) < 14) return null;
    }
    // Their first seeds, if they go in before the seed-starting email would
    // next go out (it's held back in January): told here instead.
    const first = firstSeedSowing(profile, now);
    const nextUp = first && daysBetween(today, first.date) >= 0 && daysBetween(today, first.date) <= 35
      ? { crop: cropLabel(first.crop).toLowerCase(), date: `${DAY_LABEL[first.date.getDay()]}, ${MONTH_FULL[first.date.getMonth()]} ${first.date.getDate()}`, key: ymd(first.date) }
      : null;
    const mail = organizeEmail({
      nextUp: nextUp ? { crop: nextUp.crop, date: nextUp.date } : null,
      calendarUrl: calendarUrlFor(profile),
      place: profile.origin === 'calculator' ? profile.location.label ?? '' : '',
      year: today.getMonth() === 11 ? today.getFullYear() + 1 : today.getFullYear(),
      unsubscribeUrl,
      web: profile.origin === 'calculator',
    });
    return { key, mail, unsubscribeUrl, seedKey: nextUp?.key };
  }
  if (kind === 'seed') {
    const first = firstSeedSowing(profile, now);
    if (!first && force) {
      // A test send for a garden with nothing to start from seed: sample dates.
      const mail = seedStartEmail({
        firstDate: 'Monday, January 26',
        firstCrop: 'onions',
        crops: [{ name: 'Onions', date: 'Jan 26' }, { name: 'Peppers', date: 'Feb 9' }, { name: 'Tomatoes', date: 'Feb 23' }],
        unsubscribeUrl,
        web: profile.origin === 'calculator',
      });
      return { key: 'sample', mail, unsubscribeUrl };
    }
    if (!first) return null;
    const days = daysBetween(today, first.date);
    if (!force && (days < SEED_EMAIL_DAYS[0] || days > SEED_EMAIL_DAYS[1])) return null;
    const key = ymd(first.date);
    // Once a season: the email lists every crop's date, so a later first
    // sowing (peppers after the onions) doesn't send it again. A date from
    // more than about half a year back is last season's.
    if (!force && row.seed_email_for) {
      const prev = new Date(`${row.seed_email_for}T12:00:00`);
      if (!Number.isNaN(prev.getTime()) && daysBetween(prev, first.date) < 200) return null;
    }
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
      web: profile.origin === 'calculator',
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
  const mail = soilEmail({ lastFrost: `${MONTH_FULL[lastFrost.getMonth()]} ${lastFrost.getDate()}`, unsubscribeUrl, web: profile.origin === 'calculator' });
  return { key, mail, unsubscribeUrl };
}

/** Wednesday morning: at most one guide email per garden per week.
 *
 * January is kept quiet: the first Wednesday is the "get organized" gift
 * email, and once someone has had it there's no seed starting or soil
 * email for the rest of the month (it mentions their first seed date
 * instead, when that's coming up). Seed starting and soil pick up again in
 * February. Anyone who doesn't get the January email (a new signup) gets
 * the usual ones. Otherwise seed starting goes first when more than one is
 * due (its window is the tightest), then soil. */
export async function maybeSendGuide(env: Env, row: GardenRow, local: ReturnType<typeof localParts>): Promise<void> {
  const profile = JSON.parse(row.profile_json) as GardenProfile;
  const now = new Date(Date.UTC(local.year, local.month - 1, local.day, 12));
  const organize = guideEmailFor(env, row, profile, now, 'organize');
  if (organize) {
    await sendEmail(env, row.email, organize.mail, organize.unsubscribeUrl);
    await env.DB.prepare('UPDATE gardens SET organize_email_for = ?, seed_email_for = COALESCE(?, seed_email_for) WHERE id = ?')
      .bind(organize.key, organize.seedKey ?? null, row.id)
      .run();
    return;
  }
  if (local.month === 1 && row.organize_email_for === String(local.year)) return;
  for (const kind of ['seed', 'soil'] as GuideKind[]) {
    const due = guideEmailFor(env, row, profile, now, kind);
    if (!due) continue;
    await sendEmail(env, row.email, due.mail, due.unsubscribeUrl);
    await env.DB.prepare(`UPDATE gardens SET ${kind}_email_for = ? WHERE id = ?`)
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
    `SELECT id, link_token, email, timezone, profile_json, confirmed_at, confirm_sent_at, last_digest_week, seed_email_for, soil_email_for, organize_email_for, created_at, updated_at
     FROM gardens WHERE email = ? ORDER BY updated_at DESC LIMIT 1`
  )
    .bind(email)
    .first<GardenRow>();
  if (!row) return json({ ok: false, error: 'No garden for that address' }, 404);
  // A different tag on every test send, so Gmail starts a new conversation
  // each time instead of folding the repeat behind a "...".
  const tag = `[Test ${new Date().toISOString().slice(11, 19)}] `;
  // ?kind=seed, soil, organize or calendar sends that email instead, whatever the date.
  const kind = new URL(request.url).searchParams.get('kind');
  if (kind === 'calendar') {
    const p = JSON.parse(row.profile_json) as GardenProfile;
    const sample: CalendarEvent[] = [['2027-02-05', 'indoor', 'broccoli'], ['2027-02-26', 'sow', 'peas'], ['2027-02-26', 'plant', 'potatoes'], ['2027-03-02', 'indoor', 'peppers'], ['2027-03-05', 'sow', 'lettuce'], ['2027-03-23', 'indoor', 'tomatoes'], ['2027-05-11', 'plant', 'tomatoes'], ['2027-05-11', 'plant', 'peppers'], ['2027-05-11', 'sow', 'zucchini']];
    const mail = calendarEmail(`${env.WORKER_URL}/confirm?t=test&cal=1`, p.location?.label ?? '', sample, 2027, `${env.WORKER_URL}/unsubscribe?t=test`);
    await sendEmail(env, row.email, { ...mail, subject: tag + mail.subject });
    return json({ ok: true, kind });
  }
  if (kind === 'seed' || kind === 'soil' || kind === 'organize') {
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
     WHERE confirmed_at IS NULL AND unsubscribed_at IS NULL LIMIT 40`
  ).all<Pick<GardenRow, 'id' | 'email' | 'link_token'>>();
  for (const row of pending) {
    await maybeSendConfirmation(env, row.id, row.email, row.link_token).catch((e) =>
      console.error(`confirmation failed for ${row.id}`, e)
    );
  }


  const { results } = await env.DB.prepare(
    `SELECT id, link_token, email, timezone, profile_json, confirmed_at, confirm_sent_at, last_digest_week, seed_email_for, soil_email_for, organize_email_for, created_at, updated_at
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

function page(title: string, message: string, button?: string, autoSubmit = false): Response {
  // A bare form posts back to the same URL, token and all.
  const form = button ? `<form method="post" id="go"><button type="submit">${button}</button></form>${autoSubmit ? '<script>document.getElementById("go").submit();</script>' : ''}` : '';
  const html = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title} · GardenWise</title>
<style>body{font-family:-apple-system,system-ui,sans-serif;background:#f6f1e7;color:#23302a;display:flex;min-height:100vh;align-items:center;justify-content:center;margin:0;padding:24px}main{max-width:420px;text-align:center}h1{font-size:24px;color:#2f4a3a}p{line-height:1.5}button{font:inherit;font-weight:600;background:#2f4a3a;color:#fff;border:0;border-radius:999px;padding:12px 28px;cursor:pointer}</style>
</head><body><main><h1>${title}</h1><p>${message}</p>${form}</main></body></html>`;
  return new Response(html, { headers: { 'Content-Type': 'text/html; charset=utf-8' } });
}

// ---------------------------------------------------------------------------
// gardenwise.io/calendar tracking: page events, email opens and email clicks,
// each tagged with the ad it came from (utm_source / utm_campaign /
// utm_content), for the Monday report.

type CalendarMail = (unsubscribeUrl: string, gardenId: string) => { subject: string; html: string; text: string; attachments?: { filename: string; path: string }[] };
export interface Tags { src: string; camp: string; ad: string; query: string }

const TAG_RE = /^[A-Za-z0-9._-]{1,60}$/;
export function trackingTags(v: unknown): Tags {
  const o = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>;
  const pick = (k: string) => (typeof o[k] === 'string' && TAG_RE.test(o[k] as string) ? (o[k] as string) : '');
  const t = { src: pick('src'), camp: pick('camp'), ad: pick('ad') };
  return { ...t, query: `src=${encodeURIComponent(t.src)}&camp=${encodeURIComponent(t.camp)}&ad=${encodeURIComponent(t.ad)}` };
}

const PAGE_EVENTS = new Set(['view', 'zip', 'pdf', 'print', 'app']);

export async function logEvent(env: Env, event: string, t: Pick<Tags, 'src' | 'camp' | 'ad'>, ref: string | null = null): Promise<void> {
  await env.DB.prepare('INSERT INTO calendar_events (at, event, src, campaign, ad, ref) VALUES (?, ?, ?, ?, ?, ?)')
    .bind(new Date().toISOString(), event, t.src, t.camp, t.ad, ref).run()
    .catch((e) => console.error('logEvent failed', e));
}

/** POST /t {e, src, camp, ad}: a step on the landing page. */
export async function handleTrack(request: Request, env: Env): Promise<Response> {
  let body: Record<string, unknown> = {};
  try { body = JSON.parse(await request.text()); } catch { /* sendBeacon bodies are plain text */ }
  const e = typeof body.e === 'string' ? body.e : '';
  if (PAGE_EVENTS.has(e)) await logEvent(env, e, trackingTags(body));
  return json({ ok: true });
}

const PIXEL = Uint8Array.from(atob('R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7'), (c) => c.charCodeAt(0));

/** GET /o?g=&src=&camp=&ad=: the calendar email was opened (once per garden). */
export async function handleOpen(url: URL, env: Env): Promise<Response> {
  const g = url.searchParams.get('g') ?? '';
  if (/^[0-9a-f-]{36}$/.test(g)) {
    const seen = await env.DB.prepare("SELECT 1 FROM calendar_events WHERE event = 'open' AND ref = ? LIMIT 1").bind(g).first();
    if (!seen) await logEvent(env, 'open', trackingTags(Object.fromEntries(url.searchParams)), g);
  }
  return new Response(PIXEL, { headers: { 'Content-Type': 'image/gif', 'Cache-Control': 'no-store' } });
}

const CLICK_HOSTS = new Set(['gardenwise.io', 'apps.apple.com']);
const EMAIL_CLICKS = new Set(['print', 'app']);

/** GET /c?e=&src=&camp=&ad=&u=: a link in the calendar email, counted, then on its way. */
export async function handleClick(url: URL, env: Env): Promise<Response> {
  let to: URL;
  try { to = new URL(url.searchParams.get('u') ?? ''); } catch { return Response.redirect('https://gardenwise.io/', 302); }
  if (to.protocol !== 'https:' || !CLICK_HOSTS.has(to.hostname)) return Response.redirect('https://gardenwise.io/', 302);
  const e = url.searchParams.get('e') ?? '';
  if (EMAIL_CLICKS.has(e)) await logEvent(env, `email-${e}`, trackingTags(Object.fromEntries(url.searchParams)));
  return Response.redirect(to.toString(), 302);
}
