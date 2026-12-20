// outreach.ts
// The press and blogger outreach agent. Monday and Thursday 9 AM
// (California), from Jan 4 2027 (the holidays are a bad time to pitch).
// Monday runs an hour after the Monday report. Each run:
//
//  1. Takes the next few targets from the outreach list (seeded from the
//     founder's pitch list, highest priority first).
//  2. For each, Claude searches the web for the writer, a public contact
//     address and something real from their recent work, then drafts the
//     pitch from the founder's templates.
//  3. Drafts a follow-up for pitches marked sent a week or more ago.
//  4. Looks for a few new "best gardening apps" articles to add to the list.
//  5. Emails the founder the drafts, each with an "Open in Gmail" button
//     and "I sent it" / "Skip" links.
//
// Nothing is ever sent to a writer from here: the founder reads, edits and
// sends every pitch from her own inbox.

import Anthropic from '@anthropic-ai/sdk';
import type { Env } from './reminders';
import { GmailEnv, gmailHasReply, gmailSend } from './gmail';

export interface OutreachEnv extends Env, GmailEnv {
  REPORT_TO?: string;
  REPORT_TOKEN?: string;
  ANTHROPIC_API_KEY?: string;
}

const MODEL = 'claude-opus-5-5';
const START_DATE = '2027-01-04';
// Pitches drafted per run, and new targets looked for per run, kept equal so
// the list doesn't run dry (raised from 5 a week to 10 twice a week, 2026-12-17).
const PER_RUN = 10;
const RUN_DAYS = ['Mon', 'Thu'];
const FOLLOW_UP_DAYS = 7;
const APP_STORE = 'https://apps.apple.com/app/apple-store/id6817450373?pt=129534282&ct=press&mt=8';

interface Target {
  id: string; priority: number; name: string; kind: string; why: string | null; pitch: string | null; link: string | null;
  contact_hint: string | null; status: string; contact_name: string | null; contact_email: string | null; contact_url: string | null;
  contact_source: string | null; subject: string | null; body: string | null; followup_body: string | null; token: string | null;
  drafted_at: string | null; sent_at: string | null;
  gmail_thread_id?: string | null; gmail_message_id?: string | null; followed_up_at?: string | null;
}

// ------------------------------------------------------------------ the pitch

const ABOUT = `GardenWise is a free iPhone app (founder: Darina, Sonoma County, California) that helps beginners grow their own food. Instead of a zone map, it uses ten years of daily temperature records at your exact address to find your frost dates, then tells you when to start seeds, plant, water and feed each crop. Watering skips itself after rain. Built-in seed starting and soil guides, a Sunday garden email with a supper recipe, and recipes for what's ready to pick. Plain words, one clear next step, made for people who have never grown anything. Free for up to 4 crops with every feature; Pro is $39.99 a year (or $5.99 a month) for a bigger garden. Free Pro access is offered to writers. 150+ city planting calendars at gardenwise.io/planting-calendar. A data hook: Asheville, NC and Greenville, SC are 52 miles apart, but their last spring frost is almost four weeks apart (April 22 vs March 27). Founder story: her grandparents in Ukraine grew nearly everything they ate, and she wanted growing food to feel that natural for people starting from scratch.
App Store link: ${APP_STORE}
Website: https://gardenwise.io`;

const TEMPLATES: Record<string, string> = {
  blogger: `Hi [first name],

[One genuine line about a specific recent post of theirs.]

I'm Darina, and I made GardenWise, a free iPhone app that helps beginners grow their own food. Instead of a zone map, it uses ten years of daily temperature records at your exact address to find your frost dates, then tells you when to start seeds, plant, water and feed each crop.

It's made for people who have never grown anything: plain words, one clear next step, and reminders only on days there's a real job. If it rained, it tells you to skip watering.

Two things I'd love to offer:
- Free GardenWise Pro, so you can try it with your own garden
- Frost and seed-starting dates for your readers' area, for a seed-starting post or roundup

I made it because my grandparents in Ukraine grew nearly everything they ate, and I wanted growing food to feel that natural for people starting from scratch.

App Store: [app link]
Website: https://gardenwise.io

Thank you for reading,
Darina`,
  editor: `Hi [first name],

A story idea for your spring seed-starting coverage: hardiness zones tell you which plants survive your winter, not when to plant. Asheville, NC and Greenville, SC are only 52 miles apart, but their last spring frost is almost four weeks apart (April 22 vs. March 27, from ten years of local temperature records). Start tomatoes by a general calendar and one of those gardeners is a month early.

I'm Darina, founder of GardenWise, a free iPhone app that times seed starting and planting to each gardener's real frost history. I've worked out frost and planting dates for 150+ US cities (gardenwise.io/planting-calendar) and I'm happy to share data for your readers' regions, be a source for a story, or give you free Pro access to try the app.

Would any of that be useful for what you're planning?

Darina`,
  local: `Hi [first name],

I'm Darina, a Sonoma County gardener, and I built GardenWise, a free iPhone app that helps beginners grow their own food. It works out frost dates from ten years of temperature records at your exact address, so a gardener in Petaluma and one in Healdsburg each get dates for their own backyard, not one date for the whole county.

I started it because my grandparents in Ukraine grew nearly everything they ate, and I wanted to make that feel easy for people starting from scratch. It's been on the App Store since November, and I'd love to share the story, or local planting dates for your readers ahead of spring.

Happy to talk anytime.

Darina
gardenwise.io`,
  roundup: `Hi [first name],

I read your [title of their roundup] and wanted to share an app that might fit a future update.

GardenWise is a free iPhone app for beginner food gardeners:
- Planting and seed-starting dates from ten years of temperature records at your exact address, not a zone map
- Watering that skips itself after rain, and feeding reminders for each crop
- Built-in guides for starting seeds and building healthy soil

It's free for up to 4 crops with every feature included, and Pro is $39.99 a year (or $5.99 a month) for a bigger garden. I'd be glad to send free Pro access.

App Store: [app link]

Thanks,
Darina, founder of GardenWise`,
  podcast: `Hi [first name],

[One line about an episode you liked.]

I'm Darina, founder of GardenWise, a free iPhone app that times seed starting and planting to each gardener's real frost history. I'd love to come on and talk about something that trips up a lot of beginners: why two towns in the same region can have last frosts weeks apart, and how to find your own dates (no app needed). I can also share frost dates for your listeners' area.

The story behind it: my grandparents in Ukraine grew nearly everything they ate, and I wanted that to feel easy for people starting from scratch.

Thanks for considering it,
Darina
gardenwise.io`,
};

const SUBJECTS: Record<string, string> = {
  blogger: 'Pick one: "Asheville and Greenville are 52 miles apart. Their last frost isn\'t." or "Seed-starting dates for your readers\' own backyards"',
  editor: '"Story idea: why zone maps get planting dates wrong"',
  local: '"Sonoma County founder\'s app tells beginners exactly when to plant"',
  roundup: '"For your next garden apps roundup: GardenWise"',
  podcast: '"Guest idea: why your zone map can\'t tell you when to plant"',
};

const DRAFT_SCHEMA = {
  type: 'object',
  properties: {
    contact_name: { type: 'string', description: 'Full name of the person to pitch, or "" if unknown' },
    first_name: { type: 'string' },
    contact_email: { type: 'string', description: 'A public email address seen on a page you read, or "". Never guess or construct one.' },
    contact_source: { type: 'string', description: 'URL of the page where the email (or contact form) was found, or ""' },
    contact_url: { type: 'string', description: 'Contact form or page when there is no public email, else ""' },
    personal_line: { type: 'string', description: 'The genuine, specific opening line about their recent work' },
    subject: { type: 'string' },
    body: { type: 'string', description: 'The full email, greeting to sign-off, plain text' },
    note: { type: 'string', description: 'One short sentence for the founder: anything to check before sending, or ""' },
    skip: { type: 'boolean', description: 'True if this target is no longer a fit (site gone, stopped publishing, not about food gardening)' },
  },
  required: ['contact_name', 'first_name', 'contact_email', 'contact_source', 'contact_url', 'personal_line', 'subject', 'body', 'note', 'skip'],
  additionalProperties: false,
} as const;

interface Draft {
  contact_name: string; first_name: string; contact_email: string; contact_source: string; contact_url: string;
  personal_line: string; subject: string; body: string; note: string; skip: boolean;
}

const DISCOVER_SCHEMA = {
  type: 'object',
  properties: {
    targets: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          name: { type: 'string', description: 'Publication and article, e.g. "Real Simple: Best gardening apps"' },
          link: { type: 'string' },
          why: { type: 'string', description: 'One short sentence on why it fits' },
          pitch: { type: 'string', enum: ['roundup', 'blogger', 'editor', 'podcast'] },
        },
        required: ['name', 'link', 'why', 'pitch'],
        additionalProperties: false,
      },
    },
  },
  required: ['targets'],
  additionalProperties: false,
} as const;

const SYSTEM = `You help a solo founder pitch her gardening app to writers, editors and podcasters. You research one target at a time on the web and draft a pitch she will read, edit and send herself from her own inbox.

Rules:
- Contact details must be real. Only give an email address you actually saw written on a page during this research (the person's author page, site contact page, newsletter about page, podcast site). Never guess a pattern like first.last@publication.com. If there is no public email, give the contact form or page URL instead, and say so in the note.
- Prefer the specific person: the byline of the roundup, the blog's author, the podcast host. For a newspaper or magazine desk, the relevant editor.
- The personal first line must point to something specific and real from their recent work that you read (a post, an episode, a section of the roundup). No flattery, no "I love your content".
- Use the founder's template for this kind of target, filling the bracketed parts. Keep her words; only trim if a sentence clearly doesn't fit this target. Put the App Store link where the template says [app link].
- Plain, warm, short. No em dashes. No exclamation marks except at most one. US English.
- If the target is no longer a fit (gone, stopped publishing, not about food gardening), set skip to true and explain in the note.`;

// ------------------------------------------------------------------ Claude

async function research<T>(env: OutreachEnv, prompt: string, schema: unknown, searches: number): Promise<T> {
  const client = new Anthropic({ apiKey: env.ANTHROPIC_API_KEY });
  const messages: Anthropic.Beta.BetaMessageParam[] = [{ role: 'user', content: prompt }];
  let container: string | undefined;
  for (let turn = 0; turn < 6; turn++) {
    const response = await client.beta.messages.create({
      model: MODEL,
      max_tokens: 16000,
      system: SYSTEM,
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      output_config: { effort: 'medium', format: { type: 'json_schema', schema: schema as Record<string, unknown> } },
      tools: [
        { type: 'web_search_20260318', name: 'web_search', max_uses: searches },
        { type: 'web_fetch_20260318', name: 'web_fetch', max_uses: searches },
      ],
      ...(container ? { container } : {}),
      messages,
    } as Anthropic.Beta.MessageCreateParamsNonStreaming);
    if (response.container?.id) container = response.container.id;
    if (response.stop_reason === 'refusal') throw new Error('Claude declined this one');
    if (response.stop_reason === 'pause_turn') {
      messages.push({ role: 'assistant', content: response.content as Anthropic.Beta.BetaContentBlockParam[] });
      continue;
    }
    const text = response.content.filter((b) => b.type === 'text').map((b) => (b as { text: string }).text).join('');
    return JSON.parse(text) as T;
  }
  throw new Error('research ran too long');
}

function draftPrompt(t: Target): string {
  const pitch = t.pitch && TEMPLATES[t.pitch] ? t.pitch : 'blogger';
  return `About the app:
${ABOUT}

Target: ${t.name}
Type: ${t.kind}
Why it fits: ${t.why ?? ''}
Starting link: ${t.link ?? '(none, search for it)'}
Where to look for the contact: ${t.contact_hint ?? ''}

Template to use (${pitch}):
${TEMPLATES[pitch]}

Subject line: ${SUBJECTS[pitch]}. You may adjust it slightly to fit this target.

Research this target, find the right person and a real public contact, and draft the pitch.`;
}

const randomToken = () => {
  const b = crypto.getRandomValues(new Uint8Array(18));
  return btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};

async function draftTarget(env: OutreachEnv, t: Target): Promise<Target | null> {
  const d = await research<Draft>(env, draftPrompt(t), DRAFT_SCHEMA, 6);
  const now = new Date().toISOString();
  if (d.skip) {
    await env.DB.prepare(`UPDATE outreach SET status = 'skipped', drafted_at = ?, body = ? WHERE id = ?`).bind(now, d.note, t.id).run();
    return null;
  }
  const email = /^[^@\s]+@[^@\s]+\.[a-z]{2,}$/i.test(d.contact_email.trim()) ? d.contact_email.trim() : '';
  const token = t.token ?? randomToken();
  const body = d.body;
  await env.DB.prepare(
    `UPDATE outreach SET status = 'drafted', contact_name = ?, contact_email = ?, contact_url = ?, contact_source = ?, subject = ?, body = ?, token = ?, drafted_at = ?, contact_hint = COALESCE(?, contact_hint) WHERE id = ?`,
  ).bind(d.contact_name || null, email || null, d.contact_url || null, d.contact_source || null, d.subject, body, token, now, d.note || null, t.id).run();
  return { ...t, status: 'drafted', contact_name: d.contact_name || null, contact_email: email || null, contact_url: d.contact_url || null, contact_source: d.contact_source || null, subject: d.subject, body, token, contact_hint: d.note || t.contact_hint, drafted_at: now };
}

async function discover(env: OutreachEnv, known: string[]): Promise<number> {
  const res = await research<{ targets: { name: string; link: string; why: string; pitch: string }[] }>(
    env,
    `About the app:
${ABOUT}

Find up to ${PER_RUN} NEW outreach targets for a free beginner food-gardening iPhone app: "best gardening apps" or "best garden planner apps" articles updated in the last 18 months, or beginner vegetable gardening newsletters, blogs or podcasts with a real audience. US audience preferred. Skip anything already on this list:
${known.join('\n')}

Only include targets you actually found and whose link you saw.`,
    DISCOVER_SCHEMA,
    8,
  );
  let added = 0;
  const now = new Date().toISOString();
  for (const t of res.targets.slice(0, PER_RUN)) {
    const id = t.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60);
    const r = await env.DB.prepare(
      `INSERT OR IGNORE INTO outreach (id, priority, name, kind, why, pitch, link, added_by, created_at) VALUES (?, 2, ?, ?, ?, ?, ?, 'agent', ?)`,
    ).bind(id, t.name, t.pitch === 'roundup' ? 'App roundup' : t.pitch, t.why, t.pitch, t.link, now).run();
    added += r.meta.changes ?? 0;
  }
  return added;
}

// ------------------------------------------------------------------ the email

const C = { page: '#F6EBDD', card: '#FFF8EF', pine: '#1D6B57', ink: '#2A1810', soft: '#6B5446', line: '#E6D6C4', box: '#F3E7D8' };
const SERIF = "'DM Serif Display', Georgia, serif";
const SANS = "'DM Sans', -apple-system, Helvetica, Arial, sans-serif";
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

function gmailUrl(to: string, subject: string, body: string): string {
  return `https://mail.google.com/mail/?view=cm&fs=1&to=${encodeURIComponent(to)}&su=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

function btn(label: string, href: string, solid = false): string {
  return `<a href="${esc(href)}" style="display:inline-block;margin:0 8px 8px 0;padding:10px 18px;border-radius:999px;font-family:${SANS};font-size:14px;font-weight:700;text-decoration:none;${solid ? `background:${C.pine};color:#FFFFFF;` : `border:1.5px solid ${C.pine};color:${C.pine};`}">${esc(label)}</a>`;
}

function reviewUrl(env: OutreachEnv, token: string, k: 'pitch' | 'followup') {
  return `${env.WORKER_URL}/outreach/review?t=${encodeURIComponent(token)}&k=${k}`;
}

function markUrl(env: OutreachEnv, token: string, s: string) {
  return `${env.WORKER_URL}/outreach/mark?t=${encodeURIComponent(token)}&s=${s}`;
}

function pitchCard(env: OutreachEnv, t: Target, followUp = false): string {
  const to = t.contact_email ?? '';
  const subject = followUp ? `Re: ${t.subject ?? ''}` : t.subject ?? '';
  const body = (followUp ? t.followup_body : t.body) ?? '';
  const who = t.contact_name ? `${esc(t.contact_name)}${to ? ` &lt;${esc(to)}&gt;` : ''}` : esc(to);
  const contactLine = to
    ? `<b>To:</b> ${who}${t.contact_source ? ` <span style="color:${C.soft};">· <a href="${esc(t.contact_source)}" style="color:${C.soft};">where it was found</a></span>` : ''}`
    : t.contact_url
      ? `<b>No public email.</b> ${t.contact_name ? `${esc(t.contact_name)}: ` : ''}use their <a href="${esc(t.contact_url)}" style="color:${C.pine};">contact page</a> and paste the text below.`
      : `<b>No contact found.</b> ${esc(t.contact_hint ?? '')}`;
  const viaGmail = !!env.GMAIL_OAUTH && !!to && (!followUp || !!t.gmail_thread_id);
  const buttons = viaGmail ? [
    btn(followUp ? 'Approve follow-up' : 'Approve and send', reviewUrl(env, t.token!, followUp ? 'followup' : 'pitch'), true),
    followUp ? btn('They replied', markUrl(env, t.token!, 'replied')) : btn('Skip', markUrl(env, t.token!, 'skip')),
  ].join('') : [
    to ? btn(followUp ? 'Open follow-up in Gmail' : 'Open in Gmail', gmailUrl(to, subject, body), true) : '',
    btn(followUp ? 'I sent the follow-up' : 'I sent it', markUrl(env, t.token!, followUp ? 'followed' : 'sent')),
    followUp ? btn('They replied', markUrl(env, t.token!, 'replied')) : btn('Skip', markUrl(env, t.token!, 'skip')),
  ].join('');
  return `<div style="padding:20px 0;border-top:1px solid ${C.line};font-family:${SANS};font-size:15px;line-height:22px;color:${C.ink};">
<div style="font-family:${SERIF};font-size:19px;line-height:24px;color:${C.pine};">${esc(t.name)}</div>
<div style="font-size:13px;color:${C.soft};padding:2px 0 10px;">${esc(t.kind)}${t.why && !followUp ? ` · ${esc(t.why)}` : ''}${t.link ? ` · <a href="${esc(t.link)}" style="color:${C.soft};">link</a>` : ''}</div>
<div style="padding-bottom:6px;">${contactLine}</div>
${!followUp && t.contact_hint && to ? `<div style="font-size:13px;color:${C.soft};padding-bottom:6px;">Note: ${esc(t.contact_hint)}</div>` : ''}
<div style="padding-bottom:8px;"><b>Subject:</b> ${esc(subject)}</div>
<div style="background:${C.box};border-radius:12px;padding:14px 16px;white-space:pre-wrap;font-size:14px;line-height:21px;margin-bottom:12px;">${esc(body)}</div>
${buttons}
</div>`;
}

function outreachEmail(env: OutreachEnv, drafts: Target[], followUps: Target[], waiting: Target[], added: number, errors: string[], replies = 0) {
  const subject = drafts.length ? `${drafts.length} pitches ready to send` : 'Your outreach update';
  const html = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link href="https://fonts.googleapis.com/css2?family=DM+Serif+Display&family=DM+Sans:wght@400;700&display=swap" rel="stylesheet"></head>
<body style="margin:0;background:${C.page};"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${C.page};"><tr><td align="center" style="padding:24px 12px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;"><tr><td style="background:${C.card};border-radius:18px;padding:28px 28px 16px;">
<div style="font-family:${SANS};font-size:17px;line-height:25px;color:${C.ink};">${drafts.length ? `Here are today's pitches, researched and written. Read each one and change anything that doesn't sound like you. Weekday mornings are the best time to send.` : `No new pitches today.`}</div>
<div style="font-family:${SANS};font-size:13px;line-height:19px;color:${C.soft};padding:8px 0 4px;">${env.GMAIL_OAUTH ? `"Approve and send" opens the pitch to edit if you like, then sends it from hello@gardenwise.io through your Gmail. Nothing goes out until you press Send.` : `In Gmail, check the From line says hello@gardenwise.io before sending. Tap "I sent it" afterwards so the follow-up comes next week.`}</div>
${drafts.map((t) => pitchCard(env, t)).join('')}
${followUps.length ? `<div style="font-family:${SERIF};font-size:20px;color:${C.pine};padding:20px 0 0;border-top:1px solid ${C.line};">Follow-ups</div><div style="font-family:${SANS};font-size:13px;color:${C.soft};">Reply to your first email with these, so they land in the same thread.</div>${followUps.map((t) => pitchCard(env, t, true)).join('')}` : ''}
${waiting.length ? `<div style="font-family:${SANS};font-size:14px;line-height:21px;color:${C.ink};padding:16px 0 4px;border-top:1px solid ${C.line};"><b>Still to send from earlier weeks:</b> ${waiting.map((t) => (t.contact_email && t.subject && t.body ? `<a href="${esc(env.GMAIL_OAUTH ? reviewUrl(env, t.token!, 'pitch') : gmailUrl(t.contact_email, t.subject, t.body))}" style="color:${C.pine};">${esc(t.name)}</a>` : esc(t.name))).join(', ')}</div>` : ''}
<div style="font-family:${SANS};font-size:12px;color:${C.soft};padding:16px 0 8px;">${replies ? `${replies} ${replies === 1 ? 'writer' : 'writers'} replied since the last batch (check your inbox). ` : ''}${added ? `${added} new ${added === 1 ? 'target' : 'targets'} found and added to the list. ` : ''}${errors.length ? `Couldn't finish: ${esc(errors.join('; '))}.` : ''}</div>
</td></tr></table></td></tr></table></body></html>`;
  const text = [
    drafts.length ? `Today's pitches. Send each from hello@gardenwise.io.` : 'No new pitches today.',
    ...drafts.map((t) => `\n--- ${t.name}\nTo: ${t.contact_name ?? ''} ${t.contact_email ?? t.contact_url ?? '(no contact found)'}\nSubject: ${t.subject}\n\n${t.body}\n\nI sent it: ${markUrl(env, t.token!, 'sent')}`),
    ...followUps.map((t) => `\n--- Follow-up: ${t.name}\n${t.followup_body}\n\nSent: ${markUrl(env, t.token!, 'followed')}`),
  ].join('\n');
  return { subject, html, text };
}

// ------------------------------------------------------------------ run

function followUpBody(t: Target): string {
  const first = (t.contact_name ?? '').split(/\s+/)[0];
  return `Hi${first ? ` ${first}` : ''}, just bringing this back up in case it got buried in a busy inbox. Happy to send Pro access or local frost dates whenever it's useful. Either way, happy growing!

Darina`;
}

export async function runOutreach(
  env: OutreachEnv,
  send: (to: string, mail: { subject: string; html: string; text: string }) => Promise<void>,
  record: boolean,
): Promise<{ drafted: number; followUps: number; added: number; errors: string[] }> {
  if (!env.ANTHROPIC_API_KEY || !env.REPORT_TO) throw new Error('outreach is not set up');
  const all = ((await env.DB.prepare('SELECT * FROM outreach').all<Target>()).results ?? []);
  const errors: string[] = [];
  let replies = 0;

  // New targets first, so a quiet list still grows.
  let added = 0;
  try { added = await discover(env, all.map((t) => `${t.name} (${t.link ?? ''})`)); }
  catch (e) { errors.push(`finding new targets (${(e as Error).message})`); }

  const todo = ((await env.DB.prepare(`SELECT * FROM outreach WHERE status = 'todo' ORDER BY priority, created_at LIMIT ?`).bind(PER_RUN).all<Target>()).results ?? []);
  const results = await Promise.allSettled(todo.map((t) => draftTarget(env, t)));
  const drafts: Target[] = [];
  results.forEach((r, i) => {
    if (r.status === 'fulfilled') { if (r.value) drafts.push(r.value); }
    else errors.push(`${todo[i].name} (${(r.reason as Error).message})`);
  });

  // Anyone who already wrote back is marked replied, so they never get a nudge.
  if (env.GMAIL_OAUTH) {
    const open = ((await env.DB.prepare(`SELECT id, gmail_thread_id FROM outreach WHERE status = 'sent' AND gmail_thread_id IS NOT NULL`).all<{ id: string; gmail_thread_id: string }>()).results ?? []);
    for (const o of open) {
      try {
        if (await gmailHasReply(env, o.gmail_thread_id)) {
          await env.DB.prepare(`UPDATE outreach SET status = 'replied', replied_at = ? WHERE id = ?`).bind(new Date().toISOString(), o.id).run();
          replies++;
        }
      } catch (e) { errors.push(`checking replies (${(e as Error).message})`); break; }
    }
  }

  const cutoff = new Date(Date.now() - FOLLOW_UP_DAYS * 86400000).toISOString();
  const due = ((await env.DB.prepare(`SELECT * FROM outreach WHERE status = 'sent' AND sent_at < ? AND followup_drafted_at IS NULL AND replied_at IS NULL`).bind(cutoff).all<Target>()).results ?? []);
  const followUps: Target[] = [];
  for (const t of due) {
    const body = followUpBody(t);
    await env.DB.prepare('UPDATE outreach SET followup_body = ?, followup_drafted_at = ? WHERE id = ?').bind(body, new Date().toISOString(), t.id).run();
    followUps.push({ ...t, followup_body: body });
  }

  const draftedIds = new Set(drafts.map((t) => t.id));
  const waiting = ((await env.DB.prepare(`SELECT * FROM outreach WHERE status = 'drafted'`).all<Target>()).results ?? []).filter((t) => !draftedIds.has(t.id));

  await send(env.REPORT_TO, outreachEmail(env, drafts, followUps, waiting, added, errors, replies));
  if (record) await env.DB.prepare('INSERT OR REPLACE INTO outreach_runs (week, sent_at) VALUES (?, ?)').bind(laDate(), new Date().toISOString()).run();
  return { drafted: drafts.length, followUps: followUps.length, added, errors };
}

function laParts(d = new Date()) {
  const f = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Los_Angeles', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23', weekday: 'short' });
  const p = Object.fromEntries(f.formatToParts(d).map((x) => [x.type, x.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, hour: Number(p.hour), weekday: p.weekday };
}
const laDate = () => laParts().date;

export async function maybeRunOutreach(env: OutreachEnv, send: (to: string, mail: { subject: string; html: string; text: string }) => Promise<void>): Promise<void> {
  const p = laParts();
  if (!RUN_DAYS.includes(p.weekday) || p.hour !== 9 || p.date < START_DATE) return;
  if (await env.DB.prepare('SELECT 1 FROM outreach_runs WHERE week = ?').bind(p.date).first()) return;
  await runOutreach(env, send, true);
}

// ------------------------------------------------------------------ links

/** GET shows a one-button page (mail scanners prefetch links but don't
 * submit forms); POST records it. */
export async function handleOutreachMark(request: Request, url: URL, env: OutreachEnv): Promise<Response> {
  const t = url.searchParams.get('t') ?? '';
  const s = url.searchParams.get('s') ?? '';
  const labels: Record<string, [string, string]> = {
    sent: ['Mark as sent?', 'Marked as sent. The follow-up will be ready in a week.'],
    followed: ['Mark the follow-up as sent?', 'Follow-up marked as sent.'],
    replied: ['Mark as replied?', 'Wonderful. Marked as replied, so no more follow-ups.'],
    skip: ['Skip this one?', 'Skipped. It won\'t come up again.'],
  };
  if (!labels[s] || !t) return new Response('Not found', { status: 404 });
  const row = await env.DB.prepare('SELECT name FROM outreach WHERE token = ?').bind(t).first<{ name: string }>();
  if (!row) return page('Link expired', 'This pitch is no longer on the list.');
  if (request.method !== 'POST') return page(labels[s][0], row.name, 'Yes');
  const now = new Date().toISOString();
  const sql = {
    sent: `UPDATE outreach SET status = 'sent', sent_at = ? WHERE token = ?`,
    followed: `UPDATE outreach SET followed_up_at = ? WHERE token = ?`,
    replied: `UPDATE outreach SET status = 'replied', replied_at = ? WHERE token = ?`,
    skip: `UPDATE outreach SET status = 'skipped', drafted_at = COALESCE(drafted_at, ?) WHERE token = ?`,
  }[s]!;
  await env.DB.prepare(sql).bind(now, t).run();
  return page('Done', labels[s][1]);
}

function page(title: string, message: string, button?: string): Response {
  const html = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title></head>
<body style="margin:0;background:${C.page};font-family:${SANS};color:${C.ink};"><div style="max-width:420px;margin:15vh auto;padding:28px;background:${C.card};border-radius:18px;text-align:center;">
<div style="font-family:${SERIF};font-size:26px;color:${C.pine};">${esc(title)}</div><p style="font-size:16px;line-height:24px;">${esc(message)}</p>
${button ? `<form method="post"><button style="background:${C.pine};color:#fff;border:0;border-radius:999px;padding:12px 28px;font-size:16px;font-weight:700;">${esc(button)}</button></form>` : ''}</div></body></html>`;
  return new Response(html, { headers: { 'Content-Type': 'text/html; charset=utf-8' } });
}

// ------------------------------------------------------------------ approve and send

/** GET: the pitch, editable, with a Send button. POST: sends it through
 * the founder's Gmail and records the thread. A GET never sends (mail
 * scanners open links), and a pitch already sent can't be sent twice. */
export async function handleOutreachReview(request: Request, url: URL, env: OutreachEnv): Promise<Response> {
  const t = url.searchParams.get('t') ?? '';
  const k = url.searchParams.get('k') === 'followup' ? 'followup' : 'pitch';
  const row = t ? await env.DB.prepare('SELECT * FROM outreach WHERE token = ?').bind(t).first<Target>() : null;
  if (!row) return page('Link expired', 'This pitch is no longer on the list.');
  const already = k === 'pitch' ? row.status === 'sent' || row.status === 'replied' : !!row.followed_up_at;
  if (already) return page('Already sent', `${row.name}: this one has already gone out.`);
  if (k === 'followup' && !row.gmail_thread_id) return page('Send it from Gmail', 'This pitch was sent by hand, so reply to it in Gmail with the follow-up text.');

  if (request.method !== 'POST') {
    const subject = k === 'followup' ? `Re: ${row.subject ?? ''}` : row.subject ?? '';
    const body = (k === 'followup' ? row.followup_body : row.body) ?? '';
    return reviewPage(row, k, row.contact_email ?? '', subject, body);
  }

  const form = await request.formData();
  const to = String(form.get('to') ?? '').trim();
  const subject = String(form.get('subject') ?? '').trim();
  const body = String(form.get('body') ?? '').trim();
  if (!/^[^@\s]+@[^@\s]+\.[a-z]{2,}$/i.test(to) || !subject || !body) return reviewPage(row, k, to, subject, body, 'Check the address, subject and message.');
  try {
    const now = new Date().toISOString();
    if (k === 'pitch') {
      const sent = await gmailSend(env, to, subject, body);
      await env.DB.prepare(`UPDATE outreach SET status = 'sent', sent_at = ?, contact_email = ?, subject = ?, body = ?, gmail_thread_id = ?, gmail_message_id = ? WHERE id = ?`)
        .bind(now, to, subject, body, sent.threadId, sent.messageId, row.id).run();
      return page('Sent', `Your pitch to ${row.contact_name ?? row.name} is on its way from hello@gardenwise.io. If they haven't replied in a week, a follow-up will be ready for you.`);
    }
    await gmailSend(env, to, subject, body, { threadId: row.gmail_thread_id!, messageId: row.gmail_message_id ?? null });
    await env.DB.prepare('UPDATE outreach SET followed_up_at = ?, followup_body = ? WHERE id = ?').bind(now, body, row.id).run();
    return page('Sent', `Your follow-up to ${row.contact_name ?? row.name} went out in the same thread.`);
  } catch (e) {
    return reviewPage(row, k, to, subject, body, `It didn't send: ${(e as Error).message}. Nothing went out. Try again, or send it from Gmail.`);
  }
}

function reviewPage(row: Target, k: string, to: string, subject: string, body: string, error?: string): Response {
  const field = `width:100%;box-sizing:border-box;border:1.5px solid ${C.line};border-radius:12px;padding:12px 14px;font-family:${SANS};font-size:16px;color:${C.ink};background:#fff;`;
  const html = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Review: ${esc(row.name)}</title>
<link href="https://fonts.googleapis.com/css2?family=DM+Serif+Display&family=DM+Sans:wght@400;700&display=swap" rel="stylesheet"></head>
<body style="margin:0;background:${C.page};font-family:${SANS};color:${C.ink};"><div style="max-width:640px;margin:0 auto;padding:24px 16px;">
<div style="background:${C.card};border-radius:18px;padding:24px;">
<div style="font-size:13px;color:${C.soft};">${k === 'followup' ? 'Follow-up' : 'Pitch'} · from hello@gardenwise.io</div>
<div style="font-family:${SERIF};font-size:26px;line-height:32px;color:${C.pine};padding:4px 0 16px;">${esc(row.name)}</div>
${error ? `<div style="background:#FBE3DC;border-radius:12px;padding:12px 14px;margin-bottom:16px;font-size:15px;">${esc(error)}</div>` : ''}
<form method="post" style="display:flex;flex-direction:column;gap:12px;">
<label style="font-size:13px;font-weight:700;">To${row.contact_name ? ` (${esc(row.contact_name)})` : ''}<input name="to" type="email" value="${esc(to)}" style="${field}margin-top:6px;"></label>
<label style="font-size:13px;font-weight:700;">Subject<input name="subject" value="${esc(subject)}" style="${field}margin-top:6px;"${k === 'followup' ? ' readonly' : ''}></label>
<label style="font-size:13px;font-weight:700;">Message<textarea name="body" rows="18" style="${field}margin-top:6px;line-height:23px;resize:vertical;">${esc(body)}</textarea></label>
<button style="background:${C.pine};color:#fff;border:0;border-radius:999px;padding:14px 28px;font-size:17px;font-weight:700;font-family:${SANS};">Send</button>
<div style="font-size:13px;color:${C.soft};text-align:center;">Edit anything above first if you like. It sends the moment you press Send.</div>
</form></div></div></body></html>`;
  return new Response(html, { headers: { 'Content-Type': 'text/html; charset=utf-8' } });
}
