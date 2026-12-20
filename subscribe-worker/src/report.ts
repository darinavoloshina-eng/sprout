// report.ts
// The Monday acquisition report, emailed to the founder at 8 AM Pacific:
// last week's numbers next to the week before, and a short to-do list
// that Claude writes from them, aimed at getting new users.
//
// Sources, each optional (a failing one is noted in the email, never
// stops it):
//   - Google Search Console (OAuth refresh token in GSC_OAUTH)
//   - App Store Connect Analytics Reports (ASC_* key), incl. campaign
//     tags (ct=) from the website, emails and printed QR codes
//   - D1: email signups, calendar requests, unsubscribes

import Anthropic from '@anthropic-ai/sdk';
import type { Env } from './reminders';

export interface ReportEnv extends Env {
  REPORT_TO?: string;
  /** The founder's own addresses, comma separated, left out of every count. A secret so they stay out of the public repo. */
  OWN_EMAILS?: string;
  REPORT_TOKEN?: string;
  ANTHROPIC_API_KEY?: string;
  GSC_OAUTH?: string;
  ASC_PRIVATE_KEY?: string;
  ASC_KEY_ID?: string;
  ASC_ISSUER_ID?: string;
}

const TZ = 'America/Los_Angeles';
const APP_ID = '6817450373';
const ASC_REQUEST_ID = 'd14bd0ac-b7f4-4b2f-b699-6fed384b634a';
const GSC_SITE = 'sc-domain:gardenwise.io';
const MODEL = 'claude-opus-5-5';

// ------------------------------------------------------------------ dates

function ymd(d: Date): string {
  return d.toISOString().slice(0, 10);
}
function addDays(d: Date, n: number): Date {
  return new Date(d.getTime() + n * 86400000);
}
function localParts(d: Date): { date: string; weekday: string; hour: number } {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit', weekday: 'short', hour: '2-digit', hour12: false })
      .formatToParts(d)
      .map((x) => [x.type, x.value]),
  );
  return { date: `${p.year}-${p.month}-${p.day}`, weekday: p.weekday, hour: Number(p.hour) % 24 };
}
function niceDate(iso: string): string {
  return new Date(`${iso}T12:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
}

// ------------------------------------------------------------------ D1

interface SignupWeek { newGardens: number; calendarSignups: number; appSignups: number; unsubscribes: number; listSize: number; sundayList: number; everSignedUp: number }

function ownEmails(env: ReportEnv): string {
  return JSON.stringify((env.OWN_EMAILS ?? '').split(',').map((e) => e.trim().toLowerCase()).filter(Boolean));
}

/** Everyone on either list, counted once per address: the mailing list
 * (subscribers: app opt-in and website waitlist) and the Sunday garden
 * email (gardens). The founder's own addresses and their +aliases are
 * left out (?3, a JSON array). */
async function signups(env: ReportEnv, from: Date, to: Date): Promise<SignupWeek> {
  const a = from.toISOString(), b = to.toISOString();
  const row = await env.DB.prepare(
    `WITH rows AS (
       SELECT lower(email) AS e, created_at AS c, opted_in = 1 AS on_list, 0 AS sunday, 0 AS cal,
              CASE WHEN opted_in = 0 THEN updated_at END AS unsub
         FROM subscribers
       UNION ALL
       SELECT lower(email), created_at, confirmed_at IS NOT NULL AND unsubscribed_at IS NULL,
              confirmed_at IS NOT NULL AND unsubscribed_at IS NULL,
              profile_json LIKE '%"origin":"calculator"%', unsubscribed_at
         FROM gardens
     ), people AS (
       SELECT e, MIN(c) AS first, MAX(on_list) AS on_list, MAX(sunday) AS sunday, MAX(cal) AS cal, MAX(unsub) AS unsub
         FROM rows
        WHERE NOT EXISTS (SELECT 1 FROM json_each(?3) j WHERE e = j.value OR e LIKE replace(j.value, '@', '+%@'))
        GROUP BY e
     )
     SELECT
       SUM(first >= ?1 AND first < ?2) AS new_people,
       SUM(first >= ?1 AND first < ?2 AND cal) AS calendar,
       SUM(unsub >= ?1 AND unsub < ?2 AND NOT on_list) AS unsubs,
       SUM(first < ?2 AND on_list) AS list_size,
       SUM(first < ?2 AND sunday) AS sunday,
       SUM(first < ?2) AS ever
     FROM people`,
  ).bind(a, b, ownEmails(env)).first<Record<string, number | null>>();
  const n = (v: number | null | undefined) => Number(v ?? 0);
  return {
    newGardens: n(row?.new_people),
    calendarSignups: n(row?.calendar),
    appSignups: n(row?.new_people) - n(row?.calendar),
    unsubscribes: n(row?.unsubs),
    listSize: n(row?.list_size),
    sundayList: n(row?.sunday),
    everSignedUp: n(row?.ever),
  };
}

// ------------------------------------------------------------------ Search Console

interface GscRow { keys: string[]; clicks: number; impressions: number; position: number }
interface GscWeek { clicks: number; impressions: number; position: number | null; pages: GscRow[]; queries: GscRow[]; nearPageOne: GscRow[] }

async function gscToken(env: ReportEnv): Promise<string> {
  const t = JSON.parse(env.GSC_OAUTH!);
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: t.client_id, client_secret: t.client_secret, refresh_token: t.refresh_token, grant_type: 'refresh_token' }),
  });
  if (!res.ok) throw new Error(`Google sign-in failed (${res.status})`);
  return ((await res.json()) as { access_token: string }).access_token;
}

/** The site went live with the app in November 2026; Google counts start here. */
const GSC_SINCE = '2026-11-01';

async function gscQuery(token: string, start: string, end: string, dimensions: string[], rowLimit = 10): Promise<GscRow[]> {
  const res = await fetch(`https://www.googleapis.com/webmasters/v3/sites/${encodeURIComponent(GSC_SITE)}/searchAnalytics/query`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ startDate: start, endDate: end, dimensions, rowLimit }),
  });
  if (!res.ok) throw new Error(`Search Console ${res.status}`);
  return ((await res.json()) as { rows?: GscRow[] }).rows ?? [];
}

async function gscWeek(token: string, start: string, end: string, detail: boolean): Promise<GscWeek> {
  const [total] = await gscQuery(token, start, end, [], 1);
  const week: GscWeek = {
    clicks: total?.clicks ?? 0,
    impressions: total?.impressions ?? 0,
    position: total ? Math.round(total.position * 10) / 10 : null,
    pages: [], queries: [], nearPageOne: [],
  };
  if (detail) {
    const pages = await gscQuery(token, start, end, ['page'], 50);
    week.pages = [...pages].sort((x, y) => y.impressions - x.impressions).slice(0, 8);
    week.nearPageOne = pages.filter((r) => r.position <= 15).sort((x, y) => x.position - y.position).slice(0, 8);
    week.queries = (await gscQuery(token, start, end, ['query'], 25)).sort((x, y) => y.impressions - x.impressions).slice(0, 10);
  }
  return week;
}

// ------------------------------------------------------------------ App Store Connect

function b64url(bytes: ArrayBuffer | Uint8Array | string): string {
  const s = typeof bytes === 'string' ? bytes : String.fromCharCode(...new Uint8Array(bytes as ArrayBuffer));
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

async function ascToken(env: ReportEnv): Promise<string> {
  const pem = env.ASC_PRIVATE_KEY!.replace(/-----[^-]+-----/g, '').replace(/\s+/g, '');
  const der = Uint8Array.from(atob(pem), (c) => c.charCodeAt(0));
  const key = await crypto.subtle.importKey('pkcs8', der, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const now = Math.floor(Date.now() / 1000);
  const head = b64url(JSON.stringify({ alg: 'ES256', kid: env.ASC_KEY_ID, typ: 'JWT' }));
  const body = b64url(JSON.stringify({ iss: env.ASC_ISSUER_ID, iat: now, exp: now + 1100, aud: 'appstoreconnect-v1' }));
  const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, new TextEncoder().encode(`${head}.${body}`));
  return `${head}.${body}.${b64url(sig)}`;
}

async function asc<T>(token: string, path: string): Promise<T> {
  const res = await fetch(`https://api.appstoreconnect.apple.com${path}`, { headers: { Authorization: `Bearer ${token}` } });
  if (!res.ok) throw new Error(`App Store Connect ${res.status}`);
  return res.json() as Promise<T>;
}

/** Rows of one Analytics Reports instance (gzipped, tab-separated). */
async function instanceRows(token: string, instanceId: string): Promise<Record<string, string>[]> {
  const segs = await asc<{ data: { attributes: { url: string } }[] }>(token, `/v1/analyticsReportInstances/${instanceId}/segments`);
  const rows: Record<string, string>[] = [];
  for (const s of segs.data) {
    const res = await fetch(s.attributes.url);
    if (!res.ok || !res.body) continue;
    const text = await new Response(res.body.pipeThrough(new DecompressionStream('gzip'))).text();
    const [head, ...lines] = text.split('\n').filter(Boolean);
    const cols = head.split('\t').map((c) => c.trim());
    for (const l of lines) {
      const v = l.split('\t');
      rows.push(Object.fromEntries(cols.map((c, i) => [c, (v[i] ?? '').trim()])));
    }
  }
  return rows;
}

interface AscWeek { total?: { downloads: number; since: string }; downloads: number; redownloads: number; pageViews: number; impressions: number; bySource: Record<string, number>; byCampaign: Record<string, number>; weeks: number; partial?: string }

function col(row: Record<string, string>, ...names: string[]): string {
  for (const n of names) {
    const k = Object.keys(row).find((c) => c.toLowerCase() === n.toLowerCase());
    if (k !== undefined) return row[k];
  }
  return '';
}
const count = (row: Record<string, string>) => Number(col(row, 'Counts', 'Count') || 0);
const ours = (row: Record<string, string>) => !col(row, 'App Apple Identifier') || col(row, 'App Apple Identifier') === APP_ID;

type Agg = Omit<AscWeek, 'weeks' | 'partial'>;
const emptyAgg = (): Agg => ({ downloads: 0, redownloads: 0, pageViews: 0, impressions: 0, bySource: {}, byCampaign: {} });

function aggregate(kind: 'downloads' | 'engagement', rows: Record<string, string>[]): Agg {
  const w = emptyAgg();
  for (const r of rows) {
    if (!ours(r)) continue;
    const n = count(r);
    if (kind === 'engagement') {
      const ev = col(r, 'Event').toLowerCase();
      if (ev.includes('page view')) w.pageViews += n;
      else if (ev.includes('impression')) w.impressions += n;
      continue;
    }
    const type = col(r, 'Download Type').toLowerCase();
    if (type.includes('redownload')) { w.redownloads += n; continue; }
    if (type && !type.includes('first')) continue;
    w.downloads += n;
    const src = col(r, 'Source Type') || 'Unknown';
    w.bySource[src] = (w.bySource[src] ?? 0) + n;
    const camp = col(r, 'Campaign');
    if (camp) w.byCampaign[camp] = (w.byCampaign[camp] ?? 0) + n;
  }
  return w;
}

function addAgg(into: Agg, x: Agg) {
  into.downloads += x.downloads; into.redownloads += x.redownloads; into.pageViews += x.pageViews; into.impressions += x.impressions;
  for (const [k, v] of Object.entries(x.bySource)) into.bySource[k] = (into.bySource[k] ?? 0) + v;
  for (const [k, v] of Object.entries(x.byCampaign)) into.byCampaign[k] = (into.byCampaign[k] ?? 0) + v;
}

const ASC_REPORTS = { downloads: 'App Downloads Standard', engagement: 'App Store Discovery and Engagement Standard' } as const;

/** Both periods' App Store numbers. Weekly instances are fetched once and
 * saved in D1; until Apple has any weekly ones, the latest daily ones
 * (up to 7) stand in for the recent period. */
async function ascPeriods(env: Env, token: string, cur: [string, string], prev: [string, string]): Promise<[AscWeek, AscWeek]> {
  const out: [AscWeek, AscWeek] = [{ ...emptyAgg(), weeks: 0 }, { ...emptyAgg(), weeks: 0 }];
  type Inst = { data: { id: string; attributes: { processingDate: string } }[] };
  for (const kind of ['downloads', 'engagement'] as const) {
    const name = ASC_REPORTS[kind];
    const reports = await asc<{ data: { id: string; attributes: { name: string } }[] }>(
      token, `/v1/analyticsReportRequests/${ASC_REQUEST_ID}/reports?filter[name]=${encodeURIComponent(name)}`);
    const id = reports.data.find((r) => r.attributes.name === name)?.id;
    if (!id) continue;
    const weekly = await asc<Inst>(token, `/v1/analyticsReports/${id}/instances?filter[granularity]=WEEKLY&limit=12`);
    const saved = new Set(((await env.DB.prepare('SELECT processing_date FROM asc_weekly WHERE report = ?').bind(kind).all<{ processing_date: string }>()).results ?? []).map((r) => r.processing_date));
    let fetched = 0;
    for (const i of weekly.data.sort((x, y) => (x.attributes.processingDate < y.attributes.processingDate ? 1 : -1))) {
      const d = i.attributes.processingDate;
      if (saved.has(d) || d < prev[0] || fetched >= 3) continue;
      const agg = aggregate(kind, await instanceRows(token, i.id));
      await env.DB.prepare('INSERT OR REPLACE INTO asc_weekly (report, processing_date, agg_json) VALUES (?, ?, ?)').bind(kind, d, JSON.stringify(agg)).run();
      fetched++;
    }
    const rows = ((await env.DB.prepare('SELECT processing_date, agg_json FROM asc_weekly WHERE report = ?').bind(kind).all<{ processing_date: string; agg_json: string }>()).results ?? []);
    if (kind === 'downloads' && rows.length) {
      const since = rows.map((r) => r.processing_date).sort()[0];
      out[0].total = { downloads: rows.reduce((t, r) => t + (JSON.parse(r.agg_json) as Agg).downloads, 0), since };
    }
    for (const [k, [s0, e0]] of [cur, prev].entries()) {
      for (const r of rows) if (r.processing_date >= s0 && r.processing_date <= e0) {
        addAgg(out[k], JSON.parse(r.agg_json));
        if (kind === 'downloads') out[k].weeks++;
      }
    }
    if (!weekly.data.length) {
      const daily = await asc<Inst>(token, `/v1/analyticsReports/${id}/instances?filter[granularity]=DAILY&limit=20`);
      const picks = daily.data.filter((i) => i.attributes.processingDate >= cur[0] && i.attributes.processingDate <= cur[1])
        .sort((x, y) => (x.attributes.processingDate < y.attributes.processingDate ? 1 : -1)).slice(0, 7);
      const rows: Record<string, string>[] = [];
      for (const i of picks) rows.push(...(await instanceRows(token, i.id)));
      addAgg(out[0], aggregate(kind, rows));
      if (kind === 'downloads' && picks.length) {
        out[0].partial = `only the last ${picks.length} days so far`;
        out[0].total ??= { downloads: out[0].downloads, since: picks[picks.length - 1].attributes.processingDate };
      }
    }
  }
  return out;
}

// ------------------------------------------------------------------ the to-do list

interface Todo { task: string; why: string; minutes: number }
interface Finding { lead: string; detail: string }
interface Plan { headline: string; findings: Finding[]; todos: Todo[]; watch: string }

const CONTEXT = `GardenWise is a free iPhone gardening app (Pro subscription for unlimited crops) made by one founder. It tells people what to plant and when for their exact location, when to water from the forecast, and what to cook from the harvest. Website gardenwise.io has a seed-starting calculator, a free printable planting calendar (emailed, which signs people up for emails), 151 city planting-calendar pages, 49 state pages and a blog. Many users are older and not techy. The founder lives in Sonoma County, CA.

Current strategy (decided Dec 2026): focus only on getting new users. Priorities, in order: (1) Apple Search Ads (small test, about $150 for January) plus App Store keywords and monthly In-App Events; (2) getting listed in "best gardening apps" articles, which also lifts Google and AI answers; (3) Reddit replies the founder posts by hand; (4) local print: flyers, postcards and business cards at nurseries, a gym and seed swaps, each with its own tracked QR code. Website SEO is left to grow on its own until it shows traction. Seed-starting season (January to March) is the big moment.

Tracking: App Store links carry campaign tags: home, city-pages, state-pages, calculator, blog, email, ai, calendar (printed calendar QR), card, reddit, flyer-panic, flyer-seeds, postcard-gym (OrangeTheory), postcard-nursery, facebook (posts in Facebook gardening groups, from the Wednesday email). Apple hides very small counts for privacy, so a source with a few downloads may not show. The founder used to search for the app in the App Store almost daily, which inflates App Store search numbers.`;

const PLAN_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['headline', 'findings', 'todos', 'watch'],
  properties: {
    headline: { type: 'string', description: 'One calm, plain sentence about where things stand. No hype, no exclamation marks.' },
    findings: {
      type: 'array',
      description: '0 to 3 real changes worth knowing. Empty when nothing clearly moved.',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['lead', 'detail'],
        properties: {
          lead: { type: 'string', description: '2 to 6 words, shown in bold. E.g. "Des Moines reached page 1".' },
          detail: { type: 'string', description: 'Under 15 words.' },
        },
      },
    },
    todos: {
      type: 'array',
      description: '2 to 5 tasks, most valuable first. 2 or 3 when the numbers are flat.',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['task', 'why', 'minutes'],
        properties: {
          task: { type: 'string', description: 'Under 10 words, starts with a verb. Shown in bold.' },
          why: { type: 'string', description: 'Under 15 words.' },
          minutes: { type: 'integer' },
        },
      },
    },
    watch: { type: 'string', description: 'Under 15 words: the one number to watch next.' },
  },
} as const;

async function writePlan(env: ReportEnv, metrics: unknown, history: unknown[], lastTodos: Todo[] | null): Promise<Plan> {
  const client = new Anthropic({ apiKey: env.ANTHROPIC_API_KEY });
  const response = await client.beta.messages.create({
    model: MODEL,
    max_tokens: 16000,
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    output_config: { effort: 'high', format: { type: 'json_schema', schema: PLAN_SCHEMA } },
    system: `You write a short weekly to-do list for a solo app founder whose only goal right now is getting new users. Be concrete, calm and brief: the founder finds long or busy reports overwhelming. Every number covers the last 4 weeks compared with the 4 weeks before, so small weekly noise is smoothed out. Only call something a finding if it clearly moved (for example a page reaching Google page 1, a QR code or campaign tag getting its first downloads, a source doubling from a meaningful base); one or two extra downloads is not a finding. When the numbers are flat or too small, say plainly that it is too early to tell, give 2 or 3 tasks from the strategy, and keep going. Tie each task to a number in the data or to the strategy. When the numbers are too small to mean anything, say so plainly and lean on the strategy instead of inventing trends. Do not repeat a task from last week unless the numbers say it is still the best use of time; if a source clearly works, say to do more of it, and if one clearly does not after a fair try, say to drop it. Keep the founder's time small: the whole list should fit in about two hours. If the data has a "ready" list, those items are already written and shown in the email under "Ready to post": make one task that points to them by name (for example "Message the r/TexasGardening mods, then post once they say yes") instead of writing new copy, and count it toward the two hours. Plain words, short sentences, no jargon, no em dashes, no exclamation marks.\n\n${CONTEXT}`,
    messages: [{
      role: 'user',
      content: `The last 4 weeks and the 4 weeks before (JSON):\n${JSON.stringify(metrics)}\n\nEarlier weeks (newest first):\n${JSON.stringify(history)}\n\nLast week's to-do list:\n${JSON.stringify(lastTodos ?? 'none yet, this is the first report')}`,
    }],
  });
  if (response.stop_reason === 'refusal') throw new Error('Claude declined to write the list');
  const text = response.content.find((b) => b.type === 'text');
  if (!text || text.type !== 'text') throw new Error('No list came back');
  return JSON.parse(text.text) as Plan;
}

// ------------------------------------------------------------------ email
// Calm on purpose: one cream card, plain text, bullets, bold only for the
// task or finding itself.

const C = { page: '#F6EBDD', card: '#FFF8EF', pine: '#1D6B57', ink: '#2A1810', soft: '#6B5446', line: '#E6D6C4' };
const SERIF = "'DM Serif Display', Georgia, serif";
const SANS = "'DM Sans', -apple-system, Helvetica, Arial, sans-serif";
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

function section(title: string, items: string[]): string {
  if (!items.length) return '';
  return `<div style="font-family:${SERIF};font-size:20px;color:${C.pine};padding:22px 0 6px;">${title}</div><ul style="margin:0;padding:0 0 0 20px;font-family:${SANS};font-size:15px;line-height:22px;color:${C.ink};">${items.map((i) => `<li style="padding:5px 0;">${i}</li>`).join('')}</ul>`;
}
const soft = (t: string) => (t ? ` <span style="color:${C.soft};">${t}</span>` : '');
const paren = (t: string) => soft(t ? `(${t})` : '');

interface Metrics {
  weekOf: string;
  /** Every number covers the last 4 weeks ("thisWeek") vs the 4 before ("lastWeek"). */
  period: string;
  range: { thisWeek: string; lastWeek: string; searchThisWeek?: string };
  email?: { thisWeek: SignupWeek; lastWeek: SignupWeek };
  appStore?: { thisWeek: AscWeek; lastWeek: AscWeek };
  google?: { thisWeek: GscWeek; lastWeek: GscWeek; allTime?: { clicks: number; impressions: number; since: string } };
  missing: string[];
  /** Items written ahead of time for this week (Reddit posts, mod messages). */
  ready?: { title: string; hint: string | null; body: string }[];
  /** gardenwise.io/calendar, last 4 weeks, one row per ad (utm_content). */
  calendarPage?: CalendarAdRow[];
}

interface CalendarAdRow { ad: string; view: number; zip: number; email: number; open: number; pdf: number; print: number; app: number; emailClicks: number }

function calendarLine(r: CalendarAdRow): string {
  const pct = (n: number, d: number) => (d ? ` (${Math.round((n / d) * 100)}%)` : '');
  const saves = [r.print && `${r.print} printed`, r.pdf && `${r.pdf} saved the PDF`, r.app && `${r.app} tapped App Store`].filter(Boolean).join(', ');
  return `<b>${esc(r.ad || 'no ad tag')}</b>: ${r.view} visits, ${r.zip} entered a ZIP, ${r.email} signed up${pct(r.email, r.view)}. ${r.open} opened the email${pct(r.open, r.email)}${r.emailClicks ? `, ${r.emailClicks} clicked in it` : ''}.${saves ? `<br><span style="color:${C.soft};">${saves}</span>` : ''}`;
}

export function reportEmail(m: Metrics, plan: Plan | null, planError: string | null): { subject: string; html: string; text: string } {
  const a = m.appStore, g = m.google, e = m.email;
  const subject = `Your GardenWise Monday report`;

  const todos = plan
    ? plan.todos.map((t) => `<b>${esc(t.task)}</b> <span style="color:${C.soft};white-space:nowrap;">· ${t.minutes} min</span><br><span style="color:${C.soft};">${esc(t.why)}</span>`)
    : [`The to-do list couldn't be written this week${soft(`(${esc(planError ?? 'unknown error')})`)}. The numbers below are still right.`];
  const ready = m.ready?.length
    ? `<div style="font-family:${SERIF};font-size:20px;color:${C.pine};padding:22px 0 6px;">Ready to post</div>` +
      m.ready.map((x) => `<div style="font-family:${SANS};font-size:15px;line-height:22px;color:${C.ink};padding:8px 0 4px;"><b>${esc(x.title)}</b>${x.hint ? `<br><span style="color:${C.soft};font-size:14px;">${esc(x.hint)}</span>` : ''}</div><div style="background:#F3E7D8;border-radius:12px;padding:12px 14px;white-space:pre-wrap;font-family:${SANS};font-size:14px;line-height:21px;color:${C.ink};">${esc(x.body)}</div>`).join('')
    : '';
  const findings = (plan?.findings ?? []).map((f) => `<b>${esc(f.lead)}.</b> ${esc(f.detail)}`);

  const n = (v: number) => `<b>${Math.round(v).toLocaleString('en-US')}</b>`;
  const fmt = (v: number) => Math.round(v).toLocaleString('en-US');
  /** "up from 4" / "down from 4" / "same as before", against the 4 weeks before. */
  const vs = (now: number, before: number) =>
    Math.round(now) === Math.round(before) ? 'same as the 4 weeks before' : `${now > before ? 'up' : 'down'} from ${fmt(before)}`;

  const standing = [
    e ? `${n(e.thisWeek.listSize)} people on your email list<br>${soft(`${e.thisWeek.sundayList ?? 0} of them get the Sunday garden email`).trim()}` : '',
    a?.thisWeek.total ? `${n(a.thisWeek.total.downloads)} app downloads${paren(`since Apple's reports started, ${niceDate(a.thisWeek.total.since)}`)}` : '',
    g?.allTime ? `${n(g.allTime.clicks)} visits from Google${paren(`shown ${fmt(g.allTime.impressions)} times since ${niceDate(g.allTime.since)}`)}` : '',
  ].filter(Boolean);

  const recent = [
    a ? `${n(a.thisWeek.downloads)} app downloads${paren(a.thisWeek.partial ?? vs(a.thisWeek.downloads, a.lastWeek.downloads))}` : '',
    a && !a.thisWeek.partial ? `${n(a.thisWeek.pageViews)} visits to your App Store page${paren(vs(a.thisWeek.pageViews, a.lastWeek.pageViews))}` : '',
    e ? `${n(e.thisWeek.newGardens)} new people on the email list${paren(vs(e.thisWeek.newGardens, e.lastWeek.newGardens))}${e.thisWeek.calendarSignups ? `<br>${soft(`${e.thisWeek.calendarSignups} of them asked for the printable calendar`).trim()}` : ''}` : '',
    e && e.thisWeek.unsubscribes ? `${n(e.thisWeek.unsubscribes)} unsubscribed` : '',
    g ? `${n(g.thisWeek.clicks)} visits from Google${paren(vs(g.thisWeek.clicks, g.lastWeek.clicks))}<br>${soft(`Shown in search ${fmt(g.thisWeek.impressions)} times, ${vs(g.thisWeek.impressions, g.lastWeek.impressions)}`).trim()}` : '',
  ].filter(Boolean);

  const path = (u: string) => {
    const p = u.replace(/^https?:\/\/(www\.)?gardenwise\.io/, '').replace(/\.html$/, '');
    if (p === '' || p === '/') return 'homepage';
    const city = /^\/planting-calendar\/(.+)-([a-z]{2})$/.exec(p);
    if (city) return `${city[1].replace(/-/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())}, ${city[2].toUpperCase()}`;
    return p.replace(/^\//, '').replace(/\/$/, '');
  };
  const tags = a ? Object.entries(a.thisWeek.byCampaign).sort((x, y) => y[1] - x[1]).slice(0, 5) : [];
  const near = g ? g.thisWeek.nearPageOne.slice(0, 3) : [];
  const details = [
    tags.length ? `Downloads by tag: ${tags.map(([k, v]) => `${esc(k)} ${v}`).join(', ')}` : '',
    near.length ? `Close to Google page 1: ${near.map((r) => `${esc(path(r.keys[0]))} (spot ${Math.round(r.position)})`).join(', ')}` : '',
  ].filter(Boolean).map((t) => `<span style="color:${C.soft};">${t}</span>`);

  const html = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link href="https://fonts.googleapis.com/css2?family=DM+Serif+Display&family=DM+Sans:wght@400;700&display=swap" rel="stylesheet"></head>
<body style="margin:0;background:${C.page};"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${C.page};"><tr><td align="center" style="padding:24px 12px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;"><tr><td style="background:${C.card};border-radius:18px;padding:28px 28px 24px;">
<div style="font-family:${SANS};font-size:13px;color:${C.soft};">Monday, ${niceDate(m.weekOf)} · last 4 weeks</div>
<div style="font-family:${SANS};font-size:17px;line-height:25px;color:${C.ink};padding-top:10px;">${esc(plan?.headline ?? "Here are your numbers from the last 4 weeks.")}</div>
${section('This week', todos)}
${ready}
${section('What changed', findings)}
${section('Where things stand', standing)}
${section('Last 4 weeks', recent)}
${m.calendarPage?.length ? section('Calendar page, by ad', m.calendarPage.map(calendarLine)) : ''}
${details.length ? `<div style="font-family:${SANS};font-size:13px;line-height:20px;padding-top:10px;">${details.join('<br>')}</div>` : ''}
${plan?.watch ? `<div style="font-family:${SANS};font-size:14px;line-height:21px;color:${C.ink};padding-top:20px;border-top:1px solid ${C.line};margin-top:20px;"><b>Watch next:</b> ${esc(plan.watch)}</div>` : ''}
${m.missing.length ? `<div style="font-family:${SANS};font-size:12px;color:${C.soft};padding-top:14px;">Not included: ${esc(m.missing.join('; '))}.</div>` : ''}
</td></tr></table></td></tr></table></body></html>`;

  const text = [
    `Monday, ${niceDate(m.weekOf)} (last 4 weeks)`,
    plan?.headline ?? '',
    '',
    'THIS WEEK',
    ...(plan ? plan.todos.map((t) => `- ${t.task}. ${t.why} About ${t.minutes} min.`) : [`- The to-do list couldn't be written this week.`]),
    ...(m.ready?.length ? ['', 'READY TO POST', ...m.ready.flatMap((x) => [`* ${x.title}${x.hint ? ` (${x.hint})` : ''}`, x.body, ''])] : []),
    ...(plan?.findings.length ? ['', 'WHAT CHANGED', ...plan.findings.map((f) => `- ${f.lead}. ${f.detail}`)] : []),
    '',
    'WHERE THINGS STAND',
    ...standing.map((t) => '- ' + t.replace(/<br>/g, '. ').replace(/<[^>]+>/g, '')),
    '',
    ...(m.calendarPage?.length ? ['CALENDAR PAGE, BY AD', ...m.calendarPage.map((r) => '- ' + calendarLine(r).replace(/<br>/g, '. ').replace(/<[^>]+>/g, '')), ''] : []),
    'LAST 4 WEEKS',
    ...recent.map((t) => '- ' + t.replace(/<br>/g, '. ').replace(/<[^>]+>/g, '')),
    plan?.watch ? `\nWatch next: ${plan.watch}` : '',
    m.missing.length ? `Not included: ${m.missing.join('; ')}` : '',
  ].filter((l) => l !== null).join('\n');
  return { subject, html, text };
}

// ------------------------------------------------------------------ run

export async function buildAndSendReport(env: ReportEnv, send: (to: string, mail: { subject: string; html: string; text: string }) => Promise<void>, record: boolean): Promise<{ subject: string; todos: number; missing: string[] }> {
  const now = new Date();
  const today = localParts(now).date;
  // Exclusive end: midnight this morning in California (8 AM UTC in
  // winter, 7 AM in summer), so "this week" is the 7 local days before.
  const offsetHours = (now.getUTCHours() - localParts(now).hour + 24) % 24;
  const end = new Date(Date.parse(`${today}T00:00:00Z`) + offsetHours * 3600000);
  const thisStart = addDays(end, -28), lastStart = addDays(end, -56);
  const metrics: Metrics = {
    weekOf: today,
    period: 'thisWeek = the last 28 days, lastWeek = the 28 days before',
    range: { thisWeek: `${ymd(thisStart)} to ${ymd(addDays(end, -1))}`, lastWeek: `${ymd(lastStart)} to ${ymd(addDays(thisStart, -1))}` },
    missing: [],
  };

  try {
    metrics.email = { thisWeek: await signups(env, thisStart, end), lastWeek: await signups(env, lastStart, thisStart) };
  } catch (err) { metrics.missing.push(`email signups (${(err as Error).message})`); }

  if (env.GSC_OAUTH) {
    try {
      // Search Console lags 2 to 3 days: compare the latest 28 days it has with the 28 before.
      const gEnd = addDays(end, -3), gStart = addDays(gEnd, -27), pEnd = addDays(gStart, -1), pStart = addDays(pEnd, -27);
      const tok = await gscToken(env);
      metrics.google = { thisWeek: await gscWeek(tok, ymd(gStart), ymd(gEnd), true), lastWeek: await gscWeek(tok, ymd(pStart), ymd(pEnd), false) };
      const [all] = await gscQuery(tok, GSC_SINCE, ymd(gEnd), [], 1);
      metrics.google.allTime = { clicks: all?.clicks ?? 0, impressions: all?.impressions ?? 0, since: GSC_SINCE };
      metrics.range.searchThisWeek = `${niceDate(ymd(gStart))} to ${niceDate(ymd(gEnd))}`;
    } catch (err) { metrics.missing.push(`Google (${(err as Error).message})`); }
  } else metrics.missing.push('Google (not connected)');

  if (env.ASC_PRIVATE_KEY && env.ASC_KEY_ID && env.ASC_ISSUER_ID) {
    try {
      const tok = await ascToken(env);
      const [thisWeek, lastWeek] = await ascPeriods(env, tok, [ymd(thisStart), ymd(addDays(end, -1))], [ymd(lastStart), ymd(addDays(thisStart, -1))]);
      if (!thisWeek.weeks && !thisWeek.partial) metrics.missing.push('App Store (Apple has not published data yet)');
      else metrics.appStore = { thisWeek, lastWeek };
    } catch (err) { metrics.missing.push(`App Store (${(err as Error).message})`); }
  } else metrics.missing.push('App Store (not connected)');

  try {
    const rows = (await env.DB.prepare('SELECT ad, event, COUNT(*) AS n FROM calendar_events WHERE at >= ? AND at < ? GROUP BY ad, event')
      .bind(thisStart.toISOString(), end.toISOString()).all<{ ad: string; event: string; n: number }>()).results ?? [];
    const by: Record<string, CalendarAdRow> = {};
    for (const x of rows) {
      const row = (by[x.ad] ??= { ad: x.ad, view: 0, zip: 0, email: 0, open: 0, pdf: 0, print: 0, app: 0, emailClicks: 0 });
      if (x.event.startsWith('email-')) row.emailClicks += x.n;
      else if (x.event in row && x.event !== 'ad') (row as unknown as Record<string, number>)[x.event] += x.n;
    }
    const list = Object.values(by).sort((a, b) => b.view - a.view);
    if (list.length) metrics.calendarPage = list;
  } catch (err) { console.error('calendar page numbers', err); }

  try {
    const notes = await env.DB.prepare('SELECT title, hint, body FROM report_notes WHERE week = ? ORDER BY sort').bind(today).all<{ title: string; hint: string | null; body: string }>();
    if (notes.results?.length) metrics.ready = notes.results;
  } catch (err) { console.error('report notes', err); }

  const past = await env.DB.prepare('SELECT week, metrics_json, todo_json FROM weekly_reports ORDER BY week DESC LIMIT 4')
    .all<{ week: string; metrics_json: string; todo_json: string }>();
  const history = (past.results ?? []).map((r) => ({ week: r.week, ...JSON.parse(r.metrics_json) }));
  const lastTodos = past.results?.[0] ? (JSON.parse(past.results[0].todo_json) as Plan).todos : null;

  let plan: Plan | null = null, planError: string | null = null;
  if (env.ANTHROPIC_API_KEY) {
    try { plan = await writePlan(env, metrics, history, lastTodos); }
    catch (err) {
      planError = err instanceof Anthropic.APIError ? `Claude ${err.status}` : (err as Error).message;
      console.error('report plan failed', err);
    }
  } else planError = 'no Claude key';

  const mail = reportEmail(metrics, plan, planError);
  await send(env.REPORT_TO!, mail);
  if (record) {
    await env.DB.prepare('INSERT OR REPLACE INTO weekly_reports (week, sent_at, metrics_json, todo_json) VALUES (?, ?, ?, ?)')
      .bind(today, now.toISOString(), JSON.stringify(metrics), JSON.stringify(plan ?? { todos: [] })).run();
  }
  return { subject: mail.subject, todos: plan?.todos.length ?? 0, missing: metrics.missing };
}

/** From the hourly cron: Monday, the 8 AM hour in Pacific time, once. */
export async function maybeSendWeeklyReport(env: ReportEnv, send: (to: string, mail: { subject: string; html: string; text: string }) => Promise<void>): Promise<void> {
  if (!env.REPORT_TO) return;
  const p = localParts(new Date());
  if (p.weekday !== 'Mon' || p.hour !== 8) return;
  const done = await env.DB.prepare('SELECT 1 FROM weekly_reports WHERE week = ?').bind(p.date).first();
  if (done) return;
  await buildAndSendReport(env, send, true);
}
