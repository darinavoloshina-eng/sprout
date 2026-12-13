// emails.ts
// The HTML (and plain-text) for the two emails the Worker sends: the
// confirmation link, and the Sunday "your garden this week" email with a
// recipe of the week. Built here rather than in a provider's template
// editor because the digest is a list of days and a full recipe, which
// template variables can't loop over.
//
// Email clients ignore most modern CSS, so this is tables and inline
// styles on purpose. Fonts fall back to Georgia (headings) and the system
// sans (body), which every client has. Calm and plain, like the app:
// one column, no stacked cards, big readable type.

import type { Recipe } from '../../src/content/recipes';
import type { SundaySupper } from '../../src/content/sundaySuppers';
import { recipePool } from '../../src/engines/recipeEngine';
import type { GardenProfile } from '../../src/types';

const C = {
  page: '#F6EBDD',
  card: '#FFF8EF',
  pine: '#1D6B57',
  mint: '#DCEDE5',
  mustard: '#F1B13B',
  ink: '#2A1810',
  soft: '#6B5A4E',
  rule: '#E8D9C4',
};
// The brand fonts load in Apple Mail (most readers, on iPhone); Gmail and
// Outlook ignore web fonts and use the fallbacks, which is why the header
// is an image.
const SERIF = "'DM Serif Display', Georgia, 'Times New Roman', serif";
const SANS = "'DM Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif";
const FONTS_URL = 'https://fonts.googleapis.com/css2?family=DM+Serif+Display&family=DM+Sans:opsz,wght@9..40,400;9..40,700&display=swap';
const HEADER_URL = 'https://gardenwise.io/img/email/header.png';
const HEADER_ON_PINE_URL = 'https://gardenwise.io/img/email/header-pine.png';
/** The app's drawn line icons on mint circles, one per kind of job
 * (seed tray, shovel, flask...), rendered to PNG since email can't draw SVG. */
const ICON_BASE = 'https://gardenwise.io/img/email/icons';

/** Finished-dish photos, 1000 x 750, served from the website. */
export const RECIPE_PHOTO_BASE = 'https://gardenwise.io/img/recipes';
const SUPPER_PHOTO_BASE = 'https://gardenwise.io/img/suppers';
const WELCOME_PHOTO_URL = 'https://gardenwise.io/img/email/welcome-chard.jpg';

/** The week's recipe: a Sunday supper, or one of the app's recipes when
 * there's no supper written for that Sunday. */
export type EmailRecipe = Recipe | SundaySupper;
const APP_URL = 'https://apps.apple.com/us/app/id6817450373';

function esc(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/** Whole weeks since a fixed Sunday, so each week lands on a different
 * recipe and the same week always picks the same one (a retried send
 * doesn't change its mind). */
function weekNumber(weekStart: Date): number {
  const epoch = Date.UTC(2026, 0, 4);
  return Math.floor((weekStart.getTime() - epoch) / (7 * 86400000));
}

/** This week's recipe: from what's ready or growing in their garden first,
 * then what's in season where they live (see recipePool). */
export function weeklyRecipe(profile: GardenProfile, weekStart: Date): Recipe | null {
  const pool = recipePool(profile, weekStart);
  if (pool.length === 0) return null;
  const n = weekNumber(weekStart);
  return pool[((n % pool.length) + pool.length) % pool.length];
}

/** A full-width pine band at the top (like the website's hero), holding
 * the logo and the email's heading. */
export interface Hero {
  eyebrow: string;
  title: string;
  intro: string;
}

function shell(preheader: string, body: string, centered = false, hero?: Hero): string {
  const logo = hero
    ? ''
    : `<tr><td${centered ? ' align="center"' : ''} style="padding:0 4px 16px;"><img src="${HEADER_URL}" width="212" height="56" alt="GardenWise" style="display:block;${centered ? 'margin:0 auto;' : ''}border:0;width:212px;height:56px;font-family:${SERIF};font-size:24px;color:${C.pine};"></td></tr>`;
  const band = hero
    ? `<tr><td align="center" style="background:${C.pine};padding:24px 12px 32px;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;"><tr><td${centered ? ' align="center"' : ''} style="padding:0 4px;${centered ? 'text-align:center;' : ''}">
<img src="${HEADER_ON_PINE_URL}" width="212" height="56" alt="GardenWise" style="display:block;${centered ? 'margin:0 auto;' : ''}border:0;width:212px;height:56px;font-family:${SERIF};font-size:24px;color:${C.page};">
<div style="font-family:${SANS};font-size:13px;font-weight:700;letter-spacing:1px;text-transform:uppercase;color:${C.mustard};padding-top:24px;">${esc(hero.eyebrow)}</div>
<div style="font-family:${SERIF};font-size:36px;line-height:42px;color:${C.page};padding:8px 0 12px;">${esc(hero.title)}</div>
<div style="font-family:${SANS};font-size:17px;line-height:26px;color:#D3E8DE;">${esc(hero.intro)}</div>
</td></tr></table></td></tr>`
    : '';
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><meta name="supported-color-schemes" content="light"><title>GardenWise</title><link href="${FONTS_URL}" rel="stylesheet"></head>
<body style="margin:0;padding:0;background:${C.page};">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;">${esc(preheader)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${C.page};">${band}<tr><td align="center" style="padding:24px 12px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;">
${logo}
${body}
</table></td></tr></table><span style="display:none;font-size:0;line-height:0;max-height:0;overflow:hidden;opacity:0;">${uniqueTag()}</span></body></html>`;
}

/** Gmail folds identical endings of emails in one conversation behind a
 *  "..." (it did this to the confirm button on repeat test sends). A hidden
 *  tag that differs every send keeps the ending from ever matching. */
function uniqueTag(): string {
  return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
}

function card(inner: string, pad = 24): string {
  return `<tr><td style="background:${C.card};border-radius:16px;padding:${pad}px;">${inner}</td></tr><tr><td style="height:16px;line-height:16px;font-size:0;">&nbsp;</td></tr>`;
}

function footer(lines: string[]): string {
  if (lines.length === 0) return '';
  return `<tr><td style="padding:8px 8px 24px;font-family:${SANS};font-size:13px;line-height:20px;color:${C.soft};text-align:center;">${lines.join('<br>')}</td></tr>`;
}

function button(label: string, href: string): string {
  return `<table role="presentation" align="center" cellpadding="0" cellspacing="0" style="margin:0 auto;"><tr><td style="background:${C.pine};border-radius:999px;"><a href="${esc(href)}" style="display:inline-block;padding:14px 28px;font-family:${SANS};font-size:16px;font-weight:700;color:#FFFFFF;text-decoration:none;">${esc(label)}</a></td></tr></table>`;
}

// ---------------------------------------------------------------- confirm

export function confirmEmail(confirmUrl: string): { subject: string; html: string; text: string } {
  const subject = 'Welcome! One tap to start your Sunday garden email';
  const html = shell(
    'One tap and your first Sunday email is on its way.',
    `<tr><td style="background:${C.card};border-radius:16px;overflow:hidden;">
<img src="${WELCOME_PHOTO_URL}" width="560" alt="Rainbow chard" style="display:block;width:100%;height:auto;border:0;border-radius:16px 16px 0 0;">
<div style="padding:24px;text-align:center;">
<div style="font-family:${SERIF};font-size:21px;line-height:28px;color:${C.pine};padding:0 0 24px;">Plus a Sunday supper: a cozy recipe<br>to cook that evening.</div>
${button('Yes, send my Sunday email', confirmUrl)}
<div style="font-family:${SANS};font-size:14px;line-height:22px;color:${C.soft};padding-top:24px;">Didn't ask for this? Just ignore it and you won't hear from us.</div></div></td></tr><tr><td style="height:16px;line-height:16px;font-size:0;">&nbsp;</td></tr>` +
      footer([]),
    true,
    {
      eyebrow: 'Welcome to GardenWise',
      title: "Glad you're here",
      intro: "Every Sunday morning you'll get a short note with what your garden needs that week and your watering plan. Tap below to start.",
    },
  );
  const text = `Welcome to GardenWise. Glad you're here.\n\nEvery Sunday morning you'll get a short note with what your garden needs that week and your watering plan. Tap below to start.\n\nPlus a Sunday supper: a cozy recipe to cook that evening.\n\nConfirm here: ${confirmUrl}\n\nDidn't ask for this? Just ignore it and you won't hear from us.`;
  return { subject, html, text };
}

// ----------------------------------------------------------------- digest

export interface DigestInput {
  /** "Dec 14" */
  weekOf: string;
  /** "Monday: Start tomato seeds indoors, Feed the garlic" style, already
   * grouped by day. Empty in a quiet week. */
  days: { day: string; jobs: string[]; icons?: string[] }[];
  watering: string | null;
  /** "Your first seeds go in on Feb 3", when that's coming up. */
  seedSeason: string | null;
  recipe: EmailRecipe | null;
  /** True when the recipe's crop is in their own garden. */
  recipeFromGarden: boolean;
  unsubscribeUrl: string;
}

export function recipeBlock(r: EmailRecipe, _fromGarden: boolean, photoBase?: string): string {
  const photo = 'id' in r ? `${photoBase ?? SUPPER_PHOTO_BASE}/${r.id}.jpg` : `${photoBase ?? RECIPE_PHOTO_BASE}/${r.crop}.jpg`;
  // A family line still marked [like this] is a placeholder: never sent.
  const family = 'family' in r && r.family && !r.family.startsWith('[') ? `<div style="font-family:${SERIF};font-size:18px;line-height:26px;font-style:italic;color:${C.pine};padding-bottom:16px;">${esc(r.family)}</div>` : '';
  const ingredients = r.ingredients
    .map(
      (i) =>
        `<tr><td valign="top" style="padding:0 10px 8px 0;font-family:${SANS};font-size:16px;line-height:24px;color:${i.from ? C.pine : C.soft};">&#8226;</td><td style="padding:0 0 8px;font-family:${SANS};font-size:16px;line-height:24px;color:${C.ink};">${esc(i.text)}${
          i.from ? ` <span style="font-size:13px;font-weight:700;color:${C.pine};">from your ${i.from}</span>` : ''
        }</td></tr>`,
    )
    .join('');
  const steps = r.steps
    .map(
      (s, n) =>
        `<tr><td valign="top" style="padding:0 12px 12px 0;font-family:${SERIF};font-size:18px;line-height:24px;color:${C.pine};">${n + 1}</td><td style="padding:0 0 12px;font-family:${SANS};font-size:16px;line-height:24px;color:${C.ink};">${esc(s)}</td></tr>`,
    )
    .join('');
  // Always "from your garden": it's the promise of the whole email, and
  // the garden ingredient is tagged even for someone not growing it yet.
  const label = 'Sunday supper, from your garden';
  return `<tr><td style="background:${C.card};border-radius:16px;overflow:hidden;">
<img src="${photo}" width="560" alt="${esc(r.title)}" style="display:block;width:100%;height:auto;border:0;border-radius:16px 16px 0 0;">
<div style="padding:24px;">
<div style="font-family:${SANS};font-size:13px;font-weight:700;letter-spacing:1px;text-transform:uppercase;color:${C.pine};">${label}</div>
<div style="font-family:${SERIF};font-size:28px;line-height:34px;color:${C.ink};padding:8px 0;">${esc(r.title)}</div>
<div style="font-family:${SANS};font-size:15px;color:${C.soft};padding-bottom:16px;">${esc(r.time)} &nbsp;&#183;&nbsp; ${esc(r.serves)}</div>
${family}${r.intro.map((p) => `<div style="font-family:${SANS};font-size:16px;line-height:25px;color:${C.ink};padding-bottom:16px;">${esc(p)}</div>`).join('')}
<div style="font-family:${SERIF};font-size:20px;color:${C.ink};padding:8px 0 12px;">You'll need</div>
<table role="presentation" cellpadding="0" cellspacing="0">${ingredients}</table>
<div style="font-family:${SERIF};font-size:20px;color:${C.ink};padding:16px 0 12px;">How to make it</div>
<table role="presentation" cellpadding="0" cellspacing="0">${steps}</table>
<div style="background:${C.mint};border-radius:12px;padding:16px;margin-top:8px;font-family:${SANS};font-size:15px;line-height:23px;color:${C.ink};"><b>Keeping it fresh.</b> ${esc(r.keep)}</div>
</div></td></tr><tr><td style="height:16px;line-height:16px;font-size:0;">&nbsp;</td></tr>`;
}

export function digestEmail(d: DigestInput, opts: { hero?: boolean } = { hero: true }): { subject: string; html: string; text: string } {
  const quiet = d.days.length === 0;
  const jobCount = d.days.reduce((n, x) => n + x.jobs.length, 0);
  const lead = quiet ? 'A quiet garden week' : `${jobCount} garden ${jobCount === 1 ? 'job' : 'jobs'} this week`;
  // The same opening every week, so Sunday morning feels like a ritual;
  // the supper's name changes it each week (and keeps Gmail from folding
  // weeks into one conversation).
  const subject = d.recipe
    ? `Sunday in the garden \u00b7 Your week ahead \u00b7 Tonight: ${d.recipe.title}`
    : 'Sunday in the garden \u00b7 Your week ahead';

  const intro = quiet
    ? 'Nothing needs planting, feeding or picking this week. Enjoy the break.'
    : "Here's what your garden needs this week.";

  const jobs = quiet
    ? ''
    : `<table role="presentation" width="100%" cellpadding="0" cellspacing="0">${d.days
        .map(
          (x) =>
            `<tr><td style="padding:12px 0;border-top:1px solid ${C.rule};"><div style="font-family:${SANS};font-size:14px;font-weight:700;color:${C.pine};padding-bottom:8px;">${esc(x.day)}</div><table role="presentation" cellpadding="0" cellspacing="0">${x.jobs
              .map((j, i) => {
                const src = `${ICON_BASE}/${x.icons?.[i] ?? 'sprout'}.png`;
                return `<tr><td width="40" valign="middle" style="padding:4px 12px 4px 0;"><img src="${src}" width="40" height="40" alt="" style="display:block;width:40px;height:40px;border-radius:20px;border:0;background:${C.mint};"></td><td valign="middle" style="padding:4px 0;font-family:${SANS};font-size:17px;line-height:24px;color:${C.ink};">${esc(j)}</td></tr>`;
              })
              .join('')}</table></td></tr>`,
        )
        .join('')}</table>`;

  const extra = [d.watering ? `<b>Watering:</b> ${esc(d.watering)}` : '', d.seedSeason ? `<b>Coming up:</b> ${esc(d.seedSeason)}` : '']
    .filter(Boolean)
    // On a quiet week these lines sit alone in the card: centered, with no gap above the first.
    .map((line, i) => `<div style="font-family:${SANS};font-size:16px;line-height:25px;color:${C.ink};padding-top:${!jobs && i === 0 ? 0 : 12}px;${jobs ? '' : 'text-align:center;'}">${line}</div>`)
    .join('');

  const hero: Hero | undefined = opts.hero ? { eyebrow: `Week of ${d.weekOf}`, title: 'Your garden this week', intro } : undefined;
  const week = hero
    ? jobs || extra
      ? card(`${jobs.replace('border-top:1px solid', 'border-top:0 solid')}${extra}`)
      : ''
    : card(`
<div style="font-family:${SANS};font-size:13px;font-weight:700;letter-spacing:1px;text-transform:uppercase;color:${C.pine};">Week of ${esc(d.weekOf)}</div>
<div style="font-family:${SERIF};font-size:28px;line-height:34px;color:${C.ink};padding:8px 0 12px;">Your garden this week</div>
<div style="font-family:${SANS};font-size:17px;line-height:26px;color:${C.ink};padding-bottom:${quiet ? 0 : 8}px;">${intro}</div>
${jobs}${extra}`);

  const html = shell(
    d.recipe ? `${lead}, and a cozy supper to cook tonight.` : intro,
    week +
      (d.recipe ? recipeBlock(d.recipe, d.recipeFromGarden) : '') +
      footer([
        `<a href="${APP_URL}" style="color:${C.pine};">Open GardenWise</a> to check things off.`,
        "You're getting this because you turned on the Sunday email in GardenWise.",
        `<a href="${esc(d.unsubscribeUrl)}" style="color:${C.soft};">Unsubscribe</a>`,
      ]),
    false,
    hero,
  );

  const textParts = [
    `YOUR GARDEN THIS WEEK (week of ${d.weekOf})`,
    intro,
    ...d.days.map((x) => `${x.day}: ${x.jobs.join(', ')}`),
    d.watering ? `Watering: ${d.watering}` : '',
    d.seedSeason ? `Coming up: ${d.seedSeason}` : '',
  ];
  if (d.recipe) {
    const r = d.recipe;
    textParts.push(
      '',
      `SUNDAY SUPPER: ${r.title} (${r.time}, ${r.serves})`,
      ...r.intro,
      '',
      "You'll need:",
      ...r.ingredients.map((i) => `- ${i.text}`),
      '',
      'How to make it:',
      ...r.steps.map((s, n) => `${n + 1}. ${s}`),
      '',
      `Keeping it fresh: ${r.keep}`,
    );
  }
  textParts.push('', `Unsubscribe: ${d.unsubscribeUrl}`);
  return { subject, html, text: textParts.filter((l, i, a) => l !== '' || a[i - 1] !== '').join('\n') };
}

// ------------------------------------------------- seasonal guide emails
// Two extra emails, each sent once a season on a Wednesday morning, apart
// from the Sunday email: seed starting a week or three before the first
// indoor sowing, and soil building a few weeks before the last frost. The
// wording follows the app's Seed starting 101 and Soil building 101.

const SEEDLINGS_PHOTO_URL = 'https://gardenwise.io/img/email/seedlings.jpg';
const SOIL_PHOTO_URL = 'https://gardenwise.io/img/email/soil.jpg';
// The shopping lists on the site, with the Amazon links. Amazon doesn't
// allow its affiliate links in email, so the emails point here instead.
const SEED_PICKS_URL = 'https://gardenwise.io/blog/when-to-start-seeds-indoors.html#what-you-need';
const SOIL_PICKS_URL = 'https://gardenwise.io/blog/how-to-improve-garden-soil.html#what-to-pick-up';

/** A quiet centered link under a shopping list. */
function picksLink(href: string): string {
  return `<div style="text-align:center;padding-top:16px;"><a href="${esc(href)}" style="font-family:${SANS};font-size:16px;font-weight:700;color:${C.pine};text-decoration:underline;">See the ones we'd pick</a></div>`;
}
const SOIL_ARTICLE_URL = 'https://gardenwise.io/blog/how-to-improve-garden-soil.html';

function photoCard(src: string, alt: string, inner: string): string {
  return `<tr><td style="background:${C.card};border-radius:16px;overflow:hidden;">
<img src="${src}" width="560" alt="${esc(alt)}" style="display:block;width:100%;height:auto;border:0;border-radius:16px 16px 0 0;">
<div style="padding:24px;">${inner}</div></td></tr><tr><td style="height:16px;line-height:16px;font-size:0;">&nbsp;</td></tr>`;
}

function sectionLabel(text: string): string {
  return `<div style="font-family:${SANS};font-size:13px;font-weight:700;letter-spacing:1px;text-transform:uppercase;color:${C.pine};padding-bottom:12px;">${esc(text)}</div>`;
}

/** Icon rows: a drawn icon on a mint circle, a bold title, a short line. */
function iconRows(items: { icon: string; title: string; body: string }[]): string {
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0">${items
    .map(
      (it) =>
        `<tr><td width="40" valign="top" style="padding:6px 12px 6px 0;"><img src="${ICON_BASE}/${it.icon}.png" width="40" height="40" alt="" style="display:block;width:40px;height:40px;border-radius:20px;border:0;background:${C.mint};"></td><td valign="top" style="padding:6px 0;font-family:${SANS};font-size:16px;line-height:24px;color:${C.ink};"><b>${esc(it.title)}</b><br><span style="color:${C.soft};">${esc(it.body)}</span></td></tr>`,
    )
    .join('')}</table>`;
}

/** Numbered steps on pine circles, like the guides in the app. */
function numberedSteps(steps: { title: string; body: string }[]): string {
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0">${steps
    .map(
      (s, i) =>
        `<tr><td width="32" valign="top" style="padding:8px 12px 8px 0;"><div style="width:32px;height:32px;line-height:32px;border-radius:16px;background:${C.pine};color:#FFFFFF;text-align:center;font-family:${SANS};font-size:15px;font-weight:700;">${i + 1}</div></td><td valign="top" style="padding:8px 0;font-family:${SANS};font-size:16px;line-height:24px;color:${C.ink};"><span style="font-family:${SERIF};font-size:20px;line-height:28px;">${esc(s.title)}</span><br>${esc(s.body)}</td></tr>`,
    )
    .join('')}</table>`;
}

function guideFooter(unsubscribeUrl: string): string {
  return footer([
    `<a href="${APP_URL}" style="color:${C.pine};">Open GardenWise</a> for your dates and the full guide.`,
    "You're getting this because you turned on GardenWise emails in the app.",
    `<a href="${esc(unsubscribeUrl)}" style="color:${C.soft};">Unsubscribe</a>`,
  ]);
}

export interface SeedStartInput {
  /** "Monday, January 26" */
  firstDate: string;
  /** "onions" */
  firstCrop: string;
  /** Every crop started indoors this season, soonest first: "Onions", "Jan 26". */
  crops: { name: string; date: string }[];
  unsubscribeUrl: string;
}

const SEED_SUPPLIES = [
  { icon: 'pot', title: 'Seed-starting mix', body: 'Light and fine, so tiny roots can push through. Not garden soil or regular potting soil.' },
  { icon: 'tray', title: 'A seed tray with a clear lid', body: 'Cells keep each seedling separate, and the lid holds in moisture until they sprout.' },
  { icon: 'thermometer', title: 'A heat mat', body: 'Gentle warmth from below. Most seeds sprout days sooner, peppers especially.' },
  { icon: 'sun', title: 'A grow light', body: "A sunny window isn't bright enough. Without one, seedlings stretch tall and flop." },
  { icon: 'timer', title: 'A plug-in timer', body: 'Runs the light 14 to 16 hours a day, so you never have to remember.' },
];

const SEED_STEPS = [
  { title: 'Sow', body: 'Dampen the mix, fill the cells and sow 2 to 3 seeds per cell, about twice as deep as the seed is wide. Label every row.' },
  { title: 'Heat, then light', body: 'Lid on, tray on the heat mat. Once most seeds sprout: lid off, mat off, grow light on, 2 to 3 inches above the leaves.' },
  { title: 'Water from below', body: 'Pour water into the tray, let it soak in for 20 minutes, then pour off the rest. Moist, never soggy.' },
  { title: 'Harden off', body: 'About a week before planting out, set seedlings outside a little longer each day. GardenWise tells you when.' },
];

export function seedStartEmail(d: SeedStartInput): { subject: string; html: string; text: string } {
  const subject = `Seed starting begins ${d.firstDate.replace(/^\w+, /, '')}`;
  const intro = `Your ${d.firstCrop} get started indoors on ${d.firstDate}. Here's what to get ready so you're all set when the day comes.`;
  const dates =
    d.crops.length > 0
      ? (
          `${sectionLabel('Your seed-starting dates')}<table role="presentation" width="100%" cellpadding="0" cellspacing="0">${d.crops
            .map(
              (c, i) =>
                `<tr><td style="padding:8px 0;${i > 0 ? `border-top:1px solid ${C.rule};` : ''}font-family:${SANS};font-size:17px;line-height:24px;color:${C.ink};">${esc(c.name)}</td><td align="right" style="padding:8px 0;${i > 0 ? `border-top:1px solid ${C.rule};` : ''}font-family:${SANS};font-size:17px;line-height:24px;font-weight:700;color:${C.pine};white-space:nowrap;">${esc(c.date)}</td></tr>`,
            )
            .join('')}</table>`
        )
      : '';
  const supplies = `${sectionLabel("What you'll need")}${iconRows(SEED_SUPPLIES)}${picksLink(SEED_PICKS_URL)}`;
  const html = shell(
    `What to get ready, and the start date for each crop.`,
    // Their own dates first, under the photo; the shopping list after.
    photoCard(SEEDLINGS_PHOTO_URL, 'Seedlings in a tray', dates || supplies) +
      (dates ? card(supplies) : '') +
      card(`${sectionLabel('How it goes')}${numberedSteps(SEED_STEPS)}`) +
      guideFooter(d.unsubscribeUrl),
    false,
    { eyebrow: 'Seed starting', title: 'Your first seeds go in soon', intro },
  );
  const text = [
    'SEED STARTING',
    intro,
    "What you'll need:",
    ...SEED_SUPPLIES.map((s) => `- ${s.title}: ${s.body}`),
    `See the ones we'd pick: ${SEED_PICKS_URL}`,
    d.crops.length ? `Your seed-starting dates:\n${d.crops.map((c) => `- ${c.name}: ${c.date}`).join('\n')}` : '',
    'How it goes:',
    ...SEED_STEPS.map((s, i) => `${i + 1}. ${s.title}. ${s.body}`),
    `Open GardenWise for your dates and the full guide: ${APP_URL}`,
    `Unsubscribe: ${d.unsubscribeUrl}`,
  ]
    .filter(Boolean)
    .join('\n\n');
  return { subject, html, text };
}

export interface SoilInput {
  /** "April 1" */
  lastFrost: string;
  unsubscribeUrl: string;
}

const SOIL_SUPPLIES = [
  { icon: 'shovel', title: 'Compost', body: 'The best thing you can add to any soil. It feeds plants slowly, helps sandy soil hold water and helps clay drain.' },
  { icon: 'flask', title: 'A soil test kit', body: "Tells you your soil's pH and what it's missing, so you add only what it needs." },
  { icon: 'leaf', title: 'Organic all-purpose fertilizer', body: 'A balanced, slow-release feed to mix in before planting.' },
  { icon: 'mulch', title: 'Mulch', body: 'Straw or shredded leaves on top hold in moisture and keep weeds down.' },
];

const SOIL_STEPS = [
  { title: 'Get to know your soil', body: 'Squeeze a handful of damp soil. Gritty is sandy, sticky is clay, crumbly like chocolate cake is just right. Whatever you have, the fix is the same: compost.' },
  { title: 'Test it once', body: 'Most vegetables like a pH of 6.0 to 7.0. A home kit works, or your local extension office will test it for a small fee.' },
  { title: 'Add compost', body: 'For a new bed, mix 2 to 3 inches into the top 6 to 8 inches. After that, an inch or two on top each spring and fall.' },
  { title: 'Feed before you plant', body: 'Mix a balanced organic fertilizer into the top few inches, following the amount on the bag.' },
  { title: "Don't step on it", body: "Walking on beds squeezes out the air roots need. And don't dig soil that's wet: wait until a handful crumbles." },
  { title: 'Keep it covered', body: 'Bare soil crusts over and grows weeds. Keep 2 to 3 inches of mulch around your plants.' },
];

export function soilEmail(d: SoilInput): { subject: string; html: string; text: string } {
  const subject = 'Time to get your soil ready';
  const intro = `Your last frost is usually around ${d.lastFrost}, so the next few weeks are the best time to feed your beds. Good soil does more for your harvest than anything else.`;
  const html = shell(
    'Six simple steps, and what to pick up.',
    photoCard(SOIL_PHOTO_URL, 'A handful of rich compost', `${sectionLabel('Six simple steps')}${numberedSteps(SOIL_STEPS)}`) +
      card(`${sectionLabel('What to pick up')}${iconRows(SOIL_SUPPLIES)}${picksLink(SOIL_PICKS_URL)}`) +
      card(
        `<div style="text-align:center;"><div style="font-family:${SERIF};font-size:21px;line-height:28px;color:${C.pine};padding-bottom:20px;">Want the longer version?</div>${button('Read How to improve garden soil', SOIL_ARTICLE_URL)}</div>`,
      ) +
      guideFooter(d.unsubscribeUrl),
    false,
    { eyebrow: 'Soil building', title: 'Get your soil ready', intro },
  );
  const text = [
    'SOIL BUILDING',
    intro,
    'Six simple steps:',
    ...SOIL_STEPS.map((s, i) => `${i + 1}. ${s.title}. ${s.body}`),
    'What to pick up:',
    ...SOIL_SUPPLIES.map((s) => `- ${s.title}: ${s.body}`),
    `See the ones we'd pick: ${SOIL_PICKS_URL}`,
    `Want the longer version? ${SOIL_ARTICLE_URL}`,
    `Unsubscribe: ${d.unsubscribeUrl}`,
  ].join('\n\n');
  return { subject, html, text };
}
