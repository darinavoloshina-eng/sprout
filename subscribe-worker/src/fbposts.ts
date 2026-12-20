// fbposts.ts
// The Wednesday Facebook-groups email, 9 AM Pacific from Jan 6, 2027:
// a reminder to post in the gardening groups the founder joined, with six
// short, different posts Claude writes fresh each week to copy and paste.
// Most groups are local Sonoma County ones, a few are general.

import Anthropic from '@anthropic-ai/sdk';
import type { ReportEnv } from './report';

const TZ = 'America/Los_Angeles';
const MODEL = 'claude-opus-5-5';
const START = '2027-01-06';
const LINK = 'gardenwise.io/get/facebook';

export interface FbPost { kind: string; groups: string; label: string; body: string }

function localParts(d: Date): { date: string; weekday: string; hour: number; month: string } {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit', weekday: 'short', hour: '2-digit', hour12: false })
      .formatToParts(d)
      .map((x) => [x.type, x.value]),
  );
  const month = new Intl.DateTimeFormat('en-US', { timeZone: TZ, month: 'long' }).format(d);
  return { date: `${p.year}-${p.month}-${p.day}`, weekday: p.weekday, hour: Number(p.hour) % 24, month };
}

// Only things that are true. The model may not invent anything personal.
const FACTS = `About the founder and the app (the only facts you may use; never invent others):
- The founder lives in Forestville, in Sonoma County, California, and grows food at home.
- They built GardenWise for their own garden first, because keeping track of what to start and plant when was hard, then made it free for others.
- GardenWise is a free iPhone app (not on Android). It works anywhere in the world. A Pro subscription only unlocks unlimited crops.
- It uses your exact location and 10 years of your local weather history (not a ZIP code or a growing zone) to show which seeds to start indoors and the exact week for each one, and when to plant outside.
- Reminders every step of the way, from seed to harvest. Watering reminders skip themselves after rain.
- Plain, simple steps for first-time and longtime gardeners. Recipes for what you harvest.
- Free tools on the website, no app needed: a seed-starting calculator at gardenwise.io/seed-starting-calculator.
- App link for posts: ${LINK} (opens the App Store). Or "search GardenWise in the App Store".`;

const SYSTEM = `You write six short Facebook posts a week for the founder of GardenWise to paste into gardening groups they belong to. Most of the groups are local Sonoma County, California gardening groups; a few are general gardening groups with members everywhere.

The posts must read like a real neighbor talking, never like an ad. Lead with something genuinely useful for this exact week of the year, and mention GardenWise lightly, usually near the end, once. Mix these angles across the six:
- story: a short honest story about why the founder made the app for their own garden, or what keeping a garden on schedule is like. Never invent events, harvests, losses, family members, numbers or reviews. If a story needs a personal detail you don't have, leave ONE short fill-in in square brackets for the founder, like [what you planted too late last year]. Only story posts may have a bracket, at most one each.
- problem: solve one real seasonal problem with a concrete answer (what to start indoors now, frost timing, soggy winter soil, cool-season crops, seed-starting light and heat, etc.), then say the app does the timing for your own spot.
- made-for-me: plainly say "I made this for myself and thought it might help someone here", what it does, that it's free, and invite feedback.
- question: ask the group something real and easy to answer (what they're starting this month, how they track planting dates), sharing the founder's own approach and the app.

Rules:
- 4 posts for Sonoma County groups, 2 for general groups. Local posts can mention Sonoma County weather and timing (wet mild winters, valley frost pockets vs the coast, late frosts possible into April in colder spots). Be accurate; if unsure, stay general. General posts say nothing local.
- Right for the date given. January and February: cool-season crops, planning, ordering seeds, starting onions, leeks, peppers and early tomatoes indoors as the date allows. Don't tell people to plant warm crops outside early.
- Each post 50 to 130 words, a few short paragraphs, plain warm language for older, non-techy gardeners. No hashtags, no emoji, no em dashes, no "link in bio", no hype words (game changer, revolutionary), at most one exclamation mark per post.
- Include the link ${LINK} in about half of them. In the others, say it's called GardenWise, free on the App Store, and offer to share the link in the comments. Many groups dislike links.
- Never say ZIP code or growing zone as how the app works; it uses your exact location and 10 years of local weather. iPhone only; if it comes up, say so honestly.
- All six must be clearly different from each other and from the earlier weeks' posts you are shown: different openings, different topics, different angles.

${FACTS}`;

const SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['posts'],
  properties: {
    posts: {
      type: 'array',
      description: 'Exactly 6 posts: 4 for Sonoma County groups first, then 2 for general groups.',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['kind', 'groups', 'label', 'body'],
        properties: {
          kind: { type: 'string', enum: ['story', 'problem', 'made-for-me', 'question'] },
          groups: { type: 'string', enum: ['Sonoma County groups', 'General groups'] },
          label: { type: 'string', description: '3 to 7 words naming the post, e.g. "When to start peppers indoors".' },
          body: { type: 'string', description: 'The post text, ready to paste. Paragraphs separated by a blank line.' },
        },
      },
    },
  },
} as const;

async function writePosts(env: ReportEnv, date: string, month: string, earlier: string[]): Promise<FbPost[]> {
  const client = new Anthropic({ apiKey: env.ANTHROPIC_API_KEY });
  const response = await client.beta.messages.create({
    model: MODEL,
    max_tokens: 16000,
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    output_config: { effort: 'high', format: { type: 'json_schema', schema: SCHEMA } },
    system: SYSTEM,
    messages: [{
      role: 'user',
      content: `Today is Wednesday ${date} (${month}). Write this week's six posts.\n\nEarlier weeks' posts, newest first (don't repeat them):\n${earlier.length ? earlier.join('\n---\n') : 'none yet, this is the first week'}`,
    }],
  });
  if (response.stop_reason === 'refusal') throw new Error('Claude declined to write the posts');
  const text = response.content.find((b) => b.type === 'text');
  if (!text || text.type !== 'text') throw new Error('No posts came back');
  const posts = (JSON.parse(text.text) as { posts: FbPost[] }).posts;
  // Belt and braces on the house style.
  return posts.map((p) => ({ ...p, body: p.body.replace(/\s*[—–]\s*/g, ', ').trim(), label: p.label.replace(/\s*[—–]\s*/g, ', ') }));
}

// ------------------------------------------------------------------ email

const C = { page: '#F6EBDD', card: '#FFF8EF', pine: '#1D6B57', ink: '#2A1810', soft: '#6B5446', box: '#F3E7D8' };
const SERIF = "'DM Serif Display', Georgia, serif";
const SANS = "'DM Sans', -apple-system, Helvetica, Arial, sans-serif";
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

const TIPS = [
  'Post one or two a day this week, each in a different group. The same text in many groups at once gets flagged as spam.',
  'Check each group\'s rules first. If links aren\'t allowed, leave the link out and offer it in the comments.',
  'Anything in [brackets] is for you to fill in with your own detail.',
  'Answer every comment, even a short thanks. That is what makes the post travel.',
];

export function fbEmail(date: string, posts: FbPost[], error: string | null): { subject: string; html: string; text: string } {
  const nice = new Date(`${date}T12:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
  const subject = 'Wednesday: post in your Facebook gardening groups';
  const body = posts.length
    ? posts.map((p, i) => `<div style="font-family:${SANS};font-size:15px;line-height:22px;color:${C.ink};padding:16px 0 6px;"><b>${i + 1}. ${esc(p.label)}</b><br><span style="color:${C.soft};font-size:14px;">For ${esc(p.groups)} · ${esc(p.kind.replace(/-/g, ' '))}</span></div><div style="background:${C.box};border-radius:12px;padding:12px 14px;white-space:pre-wrap;font-family:${SANS};font-size:15px;line-height:22px;color:${C.ink};">${esc(p.body)}</div>`).join('')
    : `<div style="font-family:${SANS};font-size:15px;line-height:22px;color:${C.ink};padding-top:14px;">The posts couldn't be written this week <span style="color:${C.soft};">(${esc(error ?? 'unknown error')})</span>. Still worth posting one in your own words: what you're starting this month and how you keep track.</div>`;
  const html = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link href="https://fonts.googleapis.com/css2?family=DM+Serif+Display&family=DM+Sans:wght@400;700&display=swap" rel="stylesheet"></head>
<body style="margin:0;background:${C.page};"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${C.page};"><tr><td align="center" style="padding:24px 12px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;"><tr><td style="background:${C.card};border-radius:18px;padding:28px 28px 24px;">
<div style="font-family:${SANS};font-size:13px;color:${C.soft};">Wednesday, ${nice}</div>
<div style="font-family:${SERIF};font-size:24px;line-height:30px;color:${C.pine};padding-top:6px;">Time to post in your Facebook groups</div>
<ul style="margin:12px 0 0;padding:0 0 0 20px;font-family:${SANS};font-size:14px;line-height:21px;color:${C.soft};">${TIPS.map((t) => `<li style="padding:3px 0;">${esc(t)}</li>`).join('')}</ul>
${body}
</td></tr></table></td></tr></table></body></html>`;
  const text = [
    `Wednesday, ${nice}: time to post in your Facebook groups`,
    '',
    ...TIPS.map((t) => `- ${t}`),
    '',
    ...(posts.length
      ? posts.flatMap((p, i) => [`${i + 1}. ${p.label} (for ${p.groups}, ${p.kind.replace(/-/g, ' ')})`, '', p.body, '', '----', ''])
      : [`The posts couldn't be written this week (${error ?? 'unknown error'}).`]),
  ].join('\n');
  return { subject, html, text };
}

// ------------------------------------------------------------------ run

type Send = (to: string, mail: { subject: string; html: string; text: string }) => Promise<void>;

export async function buildAndSendFbPosts(env: ReportEnv, send: Send, record: boolean): Promise<{ posts: number; error: string | null }> {
  const now = new Date();
  const p = localParts(now);
  const rows = await env.DB.prepare('SELECT posts_json FROM fb_posts ORDER BY week DESC LIMIT 4').all<{ posts_json: string }>();
  const earlier = (rows.results ?? []).flatMap((r) => (JSON.parse(r.posts_json) as FbPost[]).map((x) => x.body));
  let posts: FbPost[] = [];
  let error: string | null = null;
  try {
    posts = await writePosts(env, p.date, p.month, earlier);
  } catch (err) {
    error = err instanceof Error ? err.message : String(err);
    console.error('fb posts failed', err);
  }
  // Record before sending, so an hourly retry can never send it twice.
  if (record) {
    await env.DB.prepare('INSERT OR REPLACE INTO fb_posts (week, sent_at, posts_json) VALUES (?, ?, ?)')
      .bind(p.date, now.toISOString(), JSON.stringify(posts)).run();
  }
  await send(env.REPORT_TO!, fbEmail(p.date, posts, error));
  return { posts: posts.length, error };
}

/** From the hourly cron: Wednesdays from Jan 6, 2027, the 9 AM hour in Pacific time, once. */
export async function maybeSendFbPosts(env: ReportEnv, send: Send): Promise<void> {
  if (!env.REPORT_TO) return;
  const p = localParts(new Date());
  if (p.weekday !== 'Wed' || p.hour !== 9 || p.date < START) return;
  const done = await env.DB.prepare('SELECT 1 FROM fb_posts WHERE week = ?').bind(p.date).first();
  if (done) return;
  await buildAndSendFbPosts(env, send, true);
}
