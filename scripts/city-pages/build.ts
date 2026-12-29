// Builds docs/planting-calendar/: one page per city with its frost dates
// and planting dates, computed by the app's own engine (plantingGuide.ts)
// from cached frost estimates (fetch.ts). Run: npx tsx scripts/city-pages/build.ts
import fs from 'fs';
import path from 'path';
import { CITIES, STATES, DISPLAY } from './cities';
import { LOCAL_NOTES } from './local';
import { plantingWindowsFor, parseMonthDay } from '../../src/engines/plantingGuide';
import { cropLabel } from '../../src/cropMeta';
import { CropKey } from '../../src/engines/scheduleEngine';
import { FrostEstimate } from '../../src/types';

const ROOT = path.join(__dirname, '..', '..');
const OUT = path.join(ROOT, 'docs', 'planting-calendar');
const SITE = 'https://gardenwise.io';
const APP_URL = 'https://apps.apple.com/us/app/id6817450373';
// App Store campaign links: downloads show up by source in App Store
// Connect (Analytics > Acquisition > Campaigns). pt is GardenWise's
// provider token; ct names the source.
const campaign = (ct: string) => `https://apps.apple.com/app/apple-store/id6817450373?pt=129534282&ct=${ct}&mt=8`;
const tagged = (html: string, ct: string) => html.split(APP_URL).join(campaign(ct));
const YEAR = 2027;

const CROPS: CropKey[] = ['tomatoes', 'peppers', 'eggplant', 'cucumbers', 'zucchini', 'squash', 'pumpkin', 'watermelon',
  'cantaloupe', 'corn', 'beans', 'peas', 'okra', 'sweetpotatoes', 'potatoes', 'lettuce', 'spinach', 'arugula', 'kale',
  'broccoli', 'cabbage', 'cauliflower', 'carrots', 'beets', 'radishes', 'onions', 'garlic', 'basil', 'cilantro', 'strawberries'];

const frostData: Record<string, FrostEstimate | null> = JSON.parse(fs.readFileSync(path.join(__dirname, 'data', 'frost.json'), 'utf8'));
const geoData: Record<string, { lat: number; lon: number }> = JSON.parse(fs.readFileSync(path.join(__dirname, 'data', 'geo.json'), 'utf8'));
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const md = (d: Date) => `${MONTHS[d.getMonth()]} ${d.getDate()}`;
const mdShort = (d: Date) => `${MONTHS[d.getMonth()].slice(0, 3)} ${d.getDate()}`;
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
const lower = (c: CropKey) => cropLabel(c).toLowerCase();
const stateSlug = (st: string) => STATES[st].toLowerCase().replace(/[^a-z0-9]+/g, '-');
const slugOf = (name: string, st: string) => `${(DISPLAY[name] ?? name).toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${st.toLowerCase()}`;

interface CropRow { crop: CropKey; indoor: Date | null; outdoor: Date | null; fall: Date | null; fallUntil: Date | null }
interface City { name: string; st: string; slug: string; frost: FrostEstimate; rows: CropRow[]; seasonDays: number | null; mild: boolean }

function rowsFor(fd: FrostEstimate): CropRow[] {
  return CROPS.map((crop) => {
    const wins = plantingWindowsFor(crop, fd, new Date(YEAR, 0, 1));
    const spring = wins.find((w) => w.season === 'spring' && w.outdoorDate.getFullYear() === YEAR);
    const fall = wins.find((w) => w.season === 'fall' && w.outdoorDate.getFullYear() === YEAR);
    return { crop, indoor: spring?.indoorDate ?? null, outdoor: spring?.outdoorDate ?? null, fall: fall?.outdoorDate ?? null, fallUntil: fall?.until ?? null };
  }).filter((r) => r.outdoor || r.fall);
}

const cities: City[] = [];
const skipped: string[] = [];
// Frost-free cities: no page, but the calculator still matches ZIPs to them.
const rareCities: { name: string; st: string; lat: number; lon: number }[] = [];
for (const [name, st] of CITIES) {
  const saved = frostData[`${name},${st}`];
  // Older saved estimates have no latitude; the city's own coordinates do.
  const lat = geoData[`${name},${st}`]?.lat;
  const fd = saved && saved.latitude == null && lat != null ? { ...saved, latitude: lat } : saved;
  // Frost-free most years: frost-anchored dates would mislead.
  // Frost-free most years (no frost, only a very early last frost, or a
  // "first" and "last" frost that are really the same rare cold morning):
  // frost-anchored dates would mislead.
  const rare = !fd || fd.lastFrostMonthDay < '01-20' ||
    (fd.firstFrostMonthDay != null && fd.firstFrostMonthDay < '04-01' && fd.firstFrostMonthDay >= fd.lastFrostMonthDay);
  if (rare) {
    skipped.push(`${name}, ${st}`);
    const g = geoData[`${name},${st}`];
    if (g) rareCities.push({ name: DISPLAY[name] ?? name, st, lat: g.lat, lon: g.lon });
    continue;
  }
  const last = parseMonthDay(fd.lastFrostMonthDay, YEAR);
  let first = fd.firstFrostMonthDay ? parseMonthDay(fd.firstFrostMonthDay, YEAR) : null;
  if (first && first < last) first = parseMonthDay(fd.firstFrostMonthDay!, YEAR + 1);
  const seasonDays = first ? Math.round((first.getTime() - last.getTime()) / 86400000) : null;
  const mild = !first || first.getFullYear() > YEAR;
  cities.push({ name: DISPLAY[name] ?? name, st, slug: slugOf(name, st), frost: fd, rows: rowsFor(fd), seasonDays, mild });
}

function list(items: string[]): string {
  if (items.length <= 1) return items.join('');
  return `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`;
}

function intro(c: City): string[] {
  const last = parseMonthDay(c.frost.lastFrostMonthDay, YEAR);
  const first = c.frost.firstFrostMonthDay ? parseMonthDay(c.frost.firstFrostMonthDay, YEAR) : null;
  const where = `${c.name}, ${c.st}`;
  const r = (k: CropKey) => c.rows.find((x) => x.crop === k);
  const tom = r('tomatoes'), gar = r('garlic'), pep = r('peppers');
  const firstIndoor = c.rows.filter((x) => x.indoor).sort((a, b) => a.indoor!.getTime() - b.indoor!.getTime())[0];
  const p: string[] = [];
  const frostLine = first
    ? c.mild
      ? `In ${where}, the last spring frost usually comes around <strong>${md(last)}</strong>, and the first frost of winter often holds off until around <strong>${md(first)}</strong>.`
      : `In ${where}, the last spring frost usually comes around <strong>${md(last)}</strong> and the first fall frost around <strong>${md(first)}</strong>, giving you about <strong>${c.seasonDays} frost-free days</strong>.`
    : `In ${where}, the last spring frost usually comes around <strong>${md(last)}</strong>, and a hard frost in fall is rare.`;
  let shape: string;
  if (c.mild) shape = `That's a mild climate, which changes the calendar: frost is brief, so cool-season crops like lettuce, kale and broccoli do their best work in fall and winter, while warm-season crops get a long run from spring into fall.`;
  else if (c.seasonDays! < 140) shape = `That's a short season, so a head start matters. Starting seeds indoors gives slow crops like peppers and tomatoes time to ripen before fall, and faster-maturing varieties are worth choosing when you can.`;
  else if (c.seasonDays! < 200) shape = `That's enough for a full summer of tomatoes, squash and beans, plus a fall round of cool-season crops if you sow them by late summer.`;
  else shape = `That's a long season with room for two gardens: cool-season crops in spring, warm-season crops through summer, and a second planting of greens and roots for fall.`;
  p.push(`${frostLine} ${shape}`);
  const bits: string[] = [];
  if (firstIndoor) bits.push(`Your first seeds go in indoors around <strong>${md(firstIndoor.indoor!)}</strong> (${lower(firstIndoor.crop)})`);
  if (pep?.indoor) bits.push(`peppers follow around ${md(pep.indoor)}`);
  if (tom?.outdoor) bits.push(`tomatoes go outside around <strong>${md(tom.outdoor)}</strong>, once the soil has warmed`);
  let second = bits.length ? `${list(bits)}.` : '';
  if (gar?.fall) second += ` Garlic goes in around ${md(gar.fall)} for next summer's harvest.`;
  p.push(second.trim());
  return p;
}

function table(c: City): string {
  const rows = [...c.rows].sort((a, b) => ((a.indoor ?? a.outdoor ?? a.fall)!.getTime() - (b.indoor ?? b.outdoor ?? b.fall)!.getTime()));
  const td = (d: Date | null, alt = '–') => (d ? mdShort(d) : alt);
  const fallCell = (r: CropRow) => (r.fall ? (r.fallUntil ? `${mdShort(r.fall)} to ${mdShort(r.fallUntil)}` : mdShort(r.fall)) : '–');
  return rows.map((r) => `      <tr><td>${cropLabel(r.crop)}</td><td>${r.indoor ? td(r.indoor) : r.outdoor ? 'Sow outside' : '–'}</td><td>${td(r.outdoor)}</td><td>${fallCell(r)}</td></tr>`).join('\n');
}

function monthly(c: City): string {
  const ev: { d: Date; kind: 'indoor' | 'out' | 'fall'; crop: CropKey }[] = [];
  for (const r of c.rows) {
    if (r.indoor) ev.push({ d: r.indoor, kind: 'indoor', crop: r.crop });
    if (r.outdoor) ev.push({ d: r.outdoor, kind: 'out', crop: r.crop });
    if (r.fall) ev.push({ d: r.fall, kind: 'fall', crop: r.crop });
  }
  const label = { indoor: 'Start indoors', out: 'Plant or sow outside', fall: c.mild ? 'Plant for fall and winter' : 'Plant for fall' };
  const out: string[] = [];
  for (let m = 0; m < 12; m++) {
    const inMonth = ev.filter((e) => e.d.getMonth() === m).sort((a, b) => a.d.getTime() - b.d.getTime());
    if (!inMonth.length) continue;
    const lines = (['indoor', 'out', 'fall'] as const).map((k) => {
      const items = inMonth.filter((e) => e.kind === k);
      if (!items.length) return '';
      return `<li><strong>${label[k]}:</strong> ${items.map((e) => `${lower(e.crop)} (${mdShort(e.d)})`).join(', ')}</li>`;
    }).filter(Boolean).join('');
    out.push(`  <h3>${MONTHS[m]}</h3>\n  <ul>${lines}</ul>`);
  }
  return out.join('\n');
}

function faqs(c: City): { q: string; a: string }[] {
  const where = `${c.name}, ${c.st}`;
  const last = parseMonthDay(c.frost.lastFrostMonthDay, YEAR);
  const first = c.frost.firstFrostMonthDay ? parseMonthDay(c.frost.firstFrostMonthDay, YEAR) : null;
  const tom = c.rows.find((r) => r.crop === 'tomatoes');
  const fallCrops = c.rows.filter((r) => r.fall && r.crop !== 'garlic').sort((a, b) => a.fall!.getTime() - b.fall!.getTime());
  const out = [{ q: `When is the last frost in ${where}?`, a: `Around ${md(last)} on average, based on the last ten years of daily temperature records. Any given year can run a week or two either way, so keep an eye on the forecast before planting frost-tender crops.` }];
  if (first) out.push({ q: `When is the first frost in ${where}?`, a: `Around ${md(first)} on average. Cover or harvest tender crops like tomatoes, peppers and basil before then.` });
  if (tom?.outdoor) out.push({ q: `When should I plant tomatoes in ${where}?`, a: `Start tomato seeds indoors around ${md(tom.indoor ?? tom.outdoor)} and plant them outside around ${md(tom.outdoor)}, after the last frost, when nights stay above about 50°F.` });
  if (fallCrops.length) out.push({ q: `Can I grow a fall garden in ${where}?`, a: `Yes. Cool-season crops do well planted in late summer and fall: ${list(fallCrops.slice(0, 4).map((r) => `${lower(r.crop)} around ${md(r.fall!)}`))}.` });
  return out;
}

const read = (p: string) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const blogPage = read('docs/blog/when-to-start-seeds-indoors.html');
const HEAD_ASSETS = blogPage.slice(blogPage.indexOf('<link rel="icon"'), blogPage.indexOf('<script type="application/ld+json">'));
const HEADER = blogPage.slice(blogPage.indexOf('<header class="site-header">'), blogPage.indexOf('</header>') + 9).replace(' aria-current="page"', '');
const FOOTER = blogPage.slice(blogPage.indexOf('<footer class="site-footer">'), blogPage.indexOf('</body>'))
  .replace(/<a href="\/blog\/">Blog<\/a>(?! · <a href="\/planting-calendar\/">)/, '<a href="/blog/">Blog</a> · <a href="/planting-calendar/">Planting calendars</a>')
  .replace('<div class="copy">As an Amazon', '<div class="copy">Weather data by <a href="https://open-meteo.com/" rel="noopener">Open-Meteo.com</a></div>\n    <div class="copy">As an Amazon');

function page(opts: { title: string; desc: string; url: string; jsonld: object[]; body: string }): string {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="apple-itunes-app" content="app-id=6817450373">
<title>${esc(opts.title)}</title>
<meta name="description" content="${esc(opts.desc)}">
<link rel="canonical" href="${opts.url}">
<meta property="og:title" content="${esc(opts.title)}">
<meta property="og:description" content="${esc(opts.desc)}">
<meta property="og:type" content="article">
${HEAD_ASSETS}${opts.jsonld.map((j) => `<script type="application/ld+json">\n${JSON.stringify(j)}\n</script>`).join('\n')}
</head>
<body>

${HEADER}
${opts.body}
${FOOTER}</body>
</html>
`;
}

const ctaBox = (where: string) => `  <div class="cta-box">
    <div class="eyebrow">GardenWise</div>
    <h3>Your dates, for your exact backyard</h3>
    <p>These dates are for ${where} as a whole. GardenWise works them out for your exact address, tells you what to plant now, and reminds you when each job is due, from starting seeds to the first harvest.</p>
    <a class="btn-primary" href="${APP_URL}">Download GardenWise free →</a>
  </div>`;

fs.mkdirSync(OUT, { recursive: true });
for (const c of cities) {
  const where = `${c.name}, ${c.st}`;
  const url = `${SITE}/planting-calendar/${c.slug}.html`;
  const last = parseMonthDay(c.frost.lastFrostMonthDay, YEAR);
  const first = c.frost.firstFrostMonthDay ? parseMonthDay(c.frost.firstFrostMonthDay, YEAR) : null;
  const q = faqs(c);
  const neighbors = cities.filter((o) => o.st === c.st && o.slug !== c.slug);
  const title = `When to Plant Vegetables in ${where}: Planting Calendar`;
  const desc = `${c.name}'s last frost is around ${md(last)}. When to start seeds and plant ${c.rows.length} vegetables, herbs and fruits, with dates from local frost history.`;
  const body = `<section class="article-hero">
  <div class="wrap">
    <a class="back-link" href="/planting-calendar/">‹ Planting calendars</a>
    <div class="article-meta">${STATES[c.st].toUpperCase()} · PLANTING CALENDAR</div>
    <h1>When to Plant Vegetables in ${where}</h1>
    <p class="article-dek">Seed-starting and planting dates for ${c.rows.length} vegetables, herbs and fruits, worked out from ${c.name}'s real frost history.</p>
  </div>
</section>

<article class="post-body">
  <div class="frost-facts">
    <div><span>Last spring frost</span><strong>${mdShort(last)}</strong></div>
    <div><span>First ${c.mild ? 'winter' : 'fall'} frost</span><strong>${first ? mdShort(first) : 'Rare'}</strong></div>
    <div><span>Frost-free days</span><strong>${c.seasonDays ?? 'Most of the year'}</strong></div>
  </div>
${intro(c).map((p) => `  <p>${p}</p>`).join('\n')}
${LOCAL_NOTES[c.slug] ? `\n  <h2>${LOCAL_NOTES[c.slug].heading}</h2>\n  <p>${LOCAL_NOTES[c.slug].text}</p>\n` : ''}
  <a class="cta-slim" href="${APP_URL}">
    <span><strong>Never miss a planting date in ${c.name}.</strong> GardenWise reminds you the day each one is due, timed to your exact backyard.</span>
    <span class="cta-slim-btn">Get the free app</span>
  </a>

  <h2>Planting dates for ${c.name}</h2>
  <div class="table-wrap">
  <table class="timing-table city-table">
    <thead><tr><th>Crop</th><th>Start indoors</th><th>Plant outside</th><th>Fall planting</th></tr></thead>
    <tbody>
${table(c)}
    </tbody>
  </table>
  </div>
  <p class="table-note">Dates are targets, not deadlines. A week either way is fine. "Sow outside" means the crop does best sown straight into the garden.</p>

${ctaBox(where)}

  <h2>${c.name} planting calendar, month by month</h2>
${monthly(c)}

  <h2>Common questions</h2>
${q.map((f) => `  <h3>${f.q}</h3>\n  <p>${f.a}</p>`).join('\n')}

  <p class="table-note">How these dates are worked out: the last and first frost are averages over the last ten years of the days the temperature near ${c.name} dropped to 34°F or below, from Open-Meteo's historical weather records. We count 34°F rather than 32°F because frost forms in the coldest spots of a garden before the wider area reads freezing. Each crop's dates count forward or back from those frosts, the same way the GardenWise app does. New to starting seeds? Read <a href="/blog/when-to-start-seeds-indoors.html">When to Start Seeds Indoors</a>.</p>
</article>

<div class="related">
  <h3>${neighbors.length ? `More planting calendars in ${STATES[c.st]}` : 'More planting calendars'}</h3>
  <div class="related-links">
${(neighbors.length ? neighbors : cities.filter((o) => o.slug !== c.slug).slice(0, 4)).map((o) => `    <a href="/planting-calendar/${o.slug}.html">When to plant vegetables in ${o.name}, ${o.st}</a>`).join('\n')}
${c.st === 'DC' ? '' : `    <a href="/planting-calendar/${stateSlug(c.st)}.html">When to plant vegetables in ${STATES[c.st]}</a>\n`}    <a href="/seed-starting-calculator/">Not near ${c.name}? Find your seed-starting dates by ZIP code</a>
    <a href="/planting-calendar/">All planting calendars</a>
  </div>
</div>
`;
  const jsonld = [
    { '@context': 'https://schema.org', '@type': 'Article', headline: title, datePublished: '2026-11-12', author: { '@type': 'Organization', name: 'GardenWise' } },
    { '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'GardenWise', item: `${SITE}/` },
      { '@type': 'ListItem', position: 2, name: 'Planting calendars', item: `${SITE}/planting-calendar/` },
      { '@type': 'ListItem', position: 3, name: where, item: url }] },
    { '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: q.map((f) => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a } })) },
  ];
  fs.writeFileSync(path.join(OUT, `${c.slug}.html`), tagged(page({ title, desc, url, jsonld, body }), 'city-pages'));
}

// Index, grouped by state.
const byState = Object.keys(STATES).filter((st) => cities.some((c) => c.st === st));
const indexBody = `<section class="article-hero">
  <div class="wrap">
    <div class="article-meta">PLANTING CALENDARS</div>
    <h1>When to Plant Vegetables: Planting Calendars by City</h1>
    <p class="article-dek">Frost dates and planting dates for ${cities.length} US cities, worked out from each city's real frost history instead of a hardiness zone. Find yours below.</p>
  </div>
</section>

<article class="post-body">
  <p>Planting by the calendar month only works if your spring arrives on schedule. These calendars start from each city's average last and first frost, then count forward and back for ${CROPS.length} common crops: when to start seeds indoors, when to plant outside, and what to plant again for fall.</p>
  <p>Not near any of these? The <a href="/seed-starting-calculator/">seed-starting calculator</a> finds your dates from your ZIP code.</p>
${byState.map((st) => `  <h2 id="${st.toLowerCase()}">${st === 'DC' ? STATES[st] : `<a href="/planting-calendar/${stateSlug(st)}.html">${STATES[st]}</a>`}</h2>\n  <ul class="city-list">${cities.filter((c) => c.st === st).map((c) => `<li><a href="/planting-calendar/${c.slug}.html">${c.name}</a></li>`).join('')}</ul>`).join('\n')}

${ctaBox('each city')}
</article>
`;
fs.writeFileSync(path.join(OUT, 'index.html'), tagged(page({
  title: 'Planting Calendars by City: When to Plant Vegetables',
  desc: `When to start seeds and plant vegetables in ${cities.length} US cities, from each city's real frost history.`,
  url: `${SITE}/planting-calendar/`,
  jsonld: [{ '@context': 'https://schema.org', '@type': 'CollectionPage', name: 'Planting calendars by city' }],
  body: indexBody,
}), 'city-pages'));

// Sitemap: keep existing entries, replace the planting-calendar ones.
const statePages = buildStatePages();
buildCalculator();

const smPath = path.join(ROOT, 'docs', 'sitemap.xml');
const sm = fs.readFileSync(smPath, 'utf8').split('\n').filter((l) => !l.includes('/planting-calendar/'));
const end = sm.findIndex((l) => l.includes('</urlset>'));
// lastmod = the day the pages were rebuilt, so Google knows to look again.
const today = new Date().toISOString().slice(0, 10);
sm.splice(end, 0, `  <url><loc>${SITE}/planting-calendar/</loc><lastmod>${today}</lastmod></url>`, ...cities.map((c) => `  <url><loc>${SITE}/planting-calendar/${c.slug}.html</loc><lastmod>${today}</lastmod></url>`),
  ...statePages.map((slug) => `  <url><loc>${SITE}/planting-calendar/${slug}.html</loc><lastmod>${today}</lastmod></url>`));
const calcLine = `  <url><loc>${SITE}/seed-starting-calculator/</loc><lastmod>${today}</lastmod></url>`;
const calcAt = sm.findIndex((l) => l.includes('/seed-starting-calculator/'));
if (calcAt >= 0) sm[calcAt] = calcLine; else sm.splice(sm.findIndex((l) => l.includes('</urlset>')), 0, calcLine);
fs.writeFileSync(smPath, sm.join('\n'));

console.log(`built ${cities.length} city pages; skipped (frost-free or no data): ${skipped.join('; ') || 'none'}`);

// ---------------------------------------------------------------- states
// One page per state: every city's frost dates, and each crop's dates as a
// range across the state's cities. Answers searches like "when to plant
// carrots in washington state", which no city page matches.

function range(ds: Date[]): string {
  if (!ds.length) return '–';
  const sorted = [...ds].sort((a, b) => a.getTime() - b.getTime());
  const a = mdShort(sorted[0]), b = mdShort(sorted[sorted.length - 1]);
  return a === b ? a : `${a} to ${b}`;
}

function buildStatePages(): string[] {
  const slugs: string[] = [];
  for (const st of Object.keys(STATES)) {
    if (st === 'DC') continue;
    const cs = cities.filter((c) => c.st === st);
    if (!cs.length) continue;
    const state = STATES[st];
    const slug = stateSlug(st);
    const url = `${SITE}/planting-calendar/${slug}.html`;
    const lastOf = (c: City) => parseMonthDay(c.frost.lastFrostMonthDay, YEAR);
    const byLast = [...cs].sort((a, b) => lastOf(a).getTime() - lastOf(b).getTime());
    const earliest = byLast[0], latest = byLast[byLast.length - 1];
    const one = cs.length === 1;
    const frostLine = one
      ? `In ${earliest.name}, the last spring frost usually comes around <strong>${md(lastOf(earliest))}</strong>.`
      : lastOf(earliest).getTime() === lastOf(latest).getTime()
        ? `Across ${state}'s main gardening cities, the last spring frost usually comes around <strong>${md(lastOf(earliest))}</strong>.`
        : `Across ${state}, the last spring frost usually comes anywhere from around <strong>${md(lastOf(earliest))}</strong> in ${earliest.name} to around <strong>${md(lastOf(latest))}</strong> in ${latest.name}, so the right planting dates depend on where you are.`;
    const cropRows = CROPS.map((crop) => {
      const rows = cs.map((c) => c.rows.find((r) => r.crop === crop)).filter((r): r is CropRow => !!r);
      return {
        crop,
        indoor: rows.map((r) => r.indoor).filter((d): d is Date => !!d),
        outdoor: rows.map((r) => r.outdoor).filter((d): d is Date => !!d),
        fall: rows.map((r) => r.fall).filter((d): d is Date => !!d),
      };
    }).filter((r) => r.indoor.length || r.outdoor.length || r.fall.length);
    const firstOf = (r: (typeof cropRows)[number]) => [...r.indoor, ...r.outdoor, ...r.fall].sort((a, b) => a.getTime() - b.getTime())[0].getTime();
    cropRows.sort((a, b) => firstOf(a) - firstOf(b));
    const tomRow = cropRows.find((r) => r.crop === 'tomatoes');
    const pepRow = cropRows.find((r) => r.crop === 'peppers');
    const firstIndoor = cropRows.filter((r) => r.indoor.length).sort((a, b) => Math.min(...a.indoor.map(Number)) - Math.min(...b.indoor.map(Number)))[0];
    const plain = (x: string) => x.replace(/ to /, ' and ');
    const q: { q: string; a: string }[] = [];
    if (tomRow?.outdoor.length) q.push({ q: `When should I plant tomatoes in ${state}?`, a: one
      ? `In ${earliest.name}, start tomato seeds indoors around ${tomRow.indoor.length ? md(tomRow.indoor[0]) : 'six weeks before the last frost'} and plant them outside around ${md(tomRow.outdoor[0])}, once nights stay above about 50°F.`
      : `Plant tomatoes outside between about ${plain(range(tomRow.outdoor))}, depending on where you are in ${state}${tomRow.indoor.length ? `, and start the seeds indoors about six weeks earlier, between ${plain(range(tomRow.indoor))}` : ''}. Wait until nights stay above about 50°F.` });
    if (firstIndoor) q.push({ q: `When should I start seeds indoors in ${state}?`, a: `The first seeds go in around ${plain(range(firstIndoor.indoor))} (${lower(firstIndoor.crop)})${pepRow?.indoor.length ? `, with peppers around ${plain(range(pepRow.indoor))}` : ''}${tomRow?.indoor.length ? ` and tomatoes around ${plain(range(tomRow.indoor))}` : ''}. For your exact dates, enter your ZIP code in the GardenWise seed-starting calculator.` });
    q.push({ q: `When is the last frost in ${state}?`, a: one
      ? `Around ${md(lastOf(earliest))} in ${earliest.name}, on average over the last ten years.`
      : `It depends on where you are: around ${md(lastOf(earliest))} in ${earliest.name} and around ${md(lastOf(latest))} in ${latest.name}, on average over the last ten years. Higher and more northern spots run later.` });
    const title = `When to Plant Vegetables in ${state}: Planting Calendar`;
    const desc = `When to start seeds and plant vegetables in ${state}, with frost dates for ${cs.length === 1 ? cs[0].name : `${cs.length} cities`} from real frost history.`;
    const body = `<section class="article-hero">
  <div class="wrap">
    <a class="back-link" href="/planting-calendar/">‹ Planting calendars</a>
    <div class="article-meta">${state.toUpperCase()} · PLANTING CALENDAR</div>
    <h1>When to Plant Vegetables in ${state}</h1>
    <p class="article-dek">Frost dates and planting dates across ${state}, worked out from real frost history${one ? ` in ${cs[0].name}` : ` in ${cs.length} cities`}.</p>
  </div>
</section>

<article class="post-body">
  <p>${frostLine} ${one ? `Gardens nearby run on much the same calendar; higher or more northern spots run a little later.` : `Find the city closest to you below for its full calendar.`}</p>

  <a class="cta-slim" href="/seed-starting-calculator/">
    <span><strong>Not near ${one ? cs[0].name : 'any of these cities'}?</strong> Enter your ZIP code to get your own seed-starting dates.</span>
    <span class="cta-slim-btn">Find my dates</span>
  </a>

  <h2>Frost dates in ${state}</h2>
  <div class="table-wrap">
  <table class="timing-table city-table">
    <thead><tr><th>City</th><th>Last spring frost</th><th>Start tomatoes indoors</th><th>Tomatoes outside</th></tr></thead>
    <tbody>
${byLast.map((c) => { const t = c.rows.find((r) => r.crop === 'tomatoes'); return `      <tr><td><a href="/planting-calendar/${c.slug}.html">${c.name}</a></td><td>${mdShort(lastOf(c))}</td><td>${t?.indoor ? mdShort(t.indoor) : '–'}</td><td>${t?.outdoor ? mdShort(t.outdoor) : '–'}</td></tr>`; }).join('\n')}
    </tbody>
  </table>
  </div>

  <h2>When to plant each crop in ${state}</h2>
  <p>${one ? `Dates for ${cs[0].name}.` : `Each range runs from the earliest city to the latest. Warmer, lower spots plant near the start of the range; colder, higher ones near the end.`}</p>
  <div class="table-wrap">
  <table class="timing-table city-table">
    <thead><tr><th>Crop</th><th>Start indoors</th><th>Plant outside</th><th>Fall planting</th></tr></thead>
    <tbody>
${cropRows.map((r) => `      <tr><td>${cropLabel(r.crop)}</td><td>${r.indoor.length ? range(r.indoor) : r.outdoor.length ? 'Sow outside' : '–'}</td><td>${range(r.outdoor)}</td><td>${range(r.fall)}</td></tr>`).join('\n')}
    </tbody>
  </table>
  </div>
  <p class="table-note">Dates are targets, not deadlines. A week either way is fine. "Sow outside" means the crop does best sown straight into the garden.</p>

${ctaBox(state)}

  <h2>Common questions</h2>
${q.map((f) => `  <h3>${f.q}</h3>\n  <p>${f.a}</p>`).join('\n')}

  <p class="table-note">How these dates are worked out: each city's last and first frost are averages over the last ten years of the days the temperature dropped to 34°F or below, from Open-Meteo's historical weather records. Each crop's dates count forward or back from those frosts, the same way the GardenWise app does.</p>
</article>

<div class="related">
  <h3>Planting calendars in ${state}</h3>
  <div class="related-links">
${cs.map((c) => `    <a href="/planting-calendar/${c.slug}.html">When to plant vegetables in ${c.name}, ${c.st}</a>`).join('\n')}
    <a href="/seed-starting-calculator/">Seed-starting calculator</a>
    <a href="/planting-calendar/">All planting calendars</a>
  </div>
</div>
`;
    const jsonld = [
      { '@context': 'https://schema.org', '@type': 'Article', headline: title, datePublished: '2026-12-14', author: { '@type': 'Organization', name: 'GardenWise' } },
      { '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'GardenWise', item: `${SITE}/` },
        { '@type': 'ListItem', position: 2, name: 'Planting calendars', item: `${SITE}/planting-calendar/` },
        { '@type': 'ListItem', position: 3, name: state, item: url }] },
      { '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: q.map((f) => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a.replace(/<[^>]+>/g, '') } })) },
    ];
    fs.writeFileSync(path.join(OUT, `${slug}.html`), tagged(page({ title, desc, url, jsonld, body }), 'state-pages'));
    slugs.push(slug);
  }
  return slugs;
}

// ------------------------------------------------------------ calculator
// gardenwise.io/seed-starting-calculator: enter a ZIP code (or share your
// location) and get seed-starting dates from the nearest city above. ZIPs
// are matched to cities here at build time (Census ZIP centroids in
// data/zcta.tsv) and served in ten small files, one per first digit, so
// the page only loads the one it needs. Reminders sign up through the
// subscribe-worker's /calculator endpoint, which sends the same seed
// starting, soil and Sunday emails the app's gardens get.


function milesBetween(a: { lat: number; lon: number }, b: { lat: number; lon: number }): number {
  const r = Math.PI / 180;
  const h = Math.sin(((b.lat - a.lat) * r) / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(((b.lon - a.lon) * r) / 2) ** 2;
  return 3958.8 * 2 * Math.asin(Math.sqrt(h));
}

function buildCalculator(): void {
  const WORKER = 'https://gardenwise-subscribe.darinavoloshina.workers.dev';
  const CALC_DIR = path.join(ROOT, 'docs', 'seed-starting-calculator');
  // Full dates: in mild climates some sowings fall in the December before.
  const iso = (d: Date | null) => (d ? `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` : null);
  // [name, state, page slug or '', lat, lon, last, first, warm, rows | 0 for frost-free]
  const data = [
    ...cities.map((c) => {
      const g = geoData[`${Object.keys(DISPLAY).find((k) => DISPLAY[k] === c.name) ?? c.name},${c.st}`];
      return [c.name, c.st, c.slug, g.lat, g.lon, c.frost.lastFrostMonthDay, c.frost.firstFrostMonthDay, c.frost.warmNightsMonthDay ?? null,
        c.rows.filter((r) => r.outdoor).map((r) => [r.crop, cropLabel(r.crop), iso(r.indoor), iso(r.outdoor)])];
    }),
    ...rareCities.map((c) => [c.name, c.st, '', c.lat, c.lon, null, null, null, 0]),
  ];
  const points = data.map((d) => ({ lat: d[3] as number, lon: d[4] as number }));

  const zcta = path.join(__dirname, 'data', 'zcta.tsv');
  fs.mkdirSync(path.join(CALC_DIR, 'zip'), { recursive: true });
  const shards: Record<string, Record<string, [number, number]>> = {};
  for (const line of fs.readFileSync(zcta, 'utf8').split('\n')) {
    const [zip, la, lo] = line.split('\t');
    if (!zip || zip < '01000') continue; // Puerto Rico and the territories: no cities to match
    const p = { lat: Number(la), lon: Number(lo) };
    let best = 0, bestMi = Infinity;
    points.forEach((q, i) => { const mi = milesBetween(p, q); if (mi < bestMi) { best = i; bestMi = mi; } });
    (shards[zip[0]] ??= {})[zip] = [best, Math.round(bestMi)];
  }
  for (const [digit, m] of Object.entries(shards)) fs.writeFileSync(path.join(CALC_DIR, 'zip', `${digit}.json`), JSON.stringify(m));

  // The worked example for "Why our dates are different", from Seattle's own
  // dates so it stays true when the frost data is refreshed.
  const sea = cities.find((c) => c.slug === 'seattle-wa')!;
  const seaLast = parseMonthDay(sea.frost.lastFrostMonthDay, YEAR);
  const seaTom = sea.rows.find((r) => r.crop === 'tomatoes')!.outdoor!;
  const faq = [
    { q: 'When should I start tomato seeds indoors?', a: 'About six weeks before you can plant them outside, which is when nights stay above about 50°F, usually a week or two after your last frost. Enter your ZIP code above for your own date.' },
    { q: 'When should I start pepper seeds indoors?', a: 'About eight weeks before they go outside. Peppers are slow to germinate and grow, so they go in a couple of weeks before tomatoes.' },
    { q: 'What should I start indoors first?', a: 'Onions usually come first, about ten weeks before your last frost, then peppers and eggplant, then tomatoes. Lettuce, broccoli and cabbage can start indoors early too, since they go out before the last frost.' },
    { q: 'Why is my tomato date weeks after my last frost?', a: `Tomatoes, peppers and basil need warm nights as well as no frost. In cool-spring places those come weeks after the last frost: in Seattle the last frost is around ${md(seaLast)}, but nights don't stay warm enough for tomatoes until around ${md(seaTom)}. Planted on the frost date, they sit cold and stunted.` },
    { q: 'How are these dates worked out?', a: 'Each date counts back from the average last spring frost near you, from the last ten years of daily temperature records. Your ZIP code is matched to the nearest of 150 US cities with frost history, so a garden much higher or colder than that city may need dates a week or two later.' },
  ];
  const body = `<section class="article-hero">
  <div class="wrap">
    <div class="article-meta">FREE TOOL · SEED STARTING</div>
    <h1>Seed-Starting Calculator</h1>
    <p class="article-dek">Enter your ZIP code to see when to start tomatoes, peppers and more indoors, and when each one goes outside.</p>
  </div>
</section>

<article class="post-body calc">
  <form class="calc-form" id="calc-form" novalidate>
    <label for="calc-zip">Your ZIP code</label>
    <div class="calc-row">
      <input id="calc-zip" name="zip" inputmode="numeric" autocomplete="postal-code" maxlength="5" placeholder="e.g. 95436" required>
      <button type="submit">Show my dates</button>
    </div>
    <button type="button" class="calc-locate" id="calc-locate">Or use my location</button>
    <p class="calc-status" id="calc-status" role="status" aria-live="polite"></p>
  </form>

  <div id="calc-result" hidden>
    <p class="calc-where" id="calc-where"></p>
    <div class="calc-next" id="calc-next"></div>
      <form class="calc-gate" id="calc-gate" novalidate hidden>
        <h3>Get your free printable calendar</h3>
        <p>It's free, no strings attached! Unsubscribe anytime.</p>
        <label class="sr-only" for="calc-gate-email">Email address</label>
        <div class="calc-row">
          <input id="calc-gate-email" type="email" autocomplete="email" placeholder="you@example.com" required>
          <button type="submit">Email me my calendar</button>
        </div>
        <p class="calc-status" id="calc-gate-status" role="status" aria-live="polite"></p>
      </form>
      <div class="calc-gate calc-free" id="calc-free" hidden>
        <h3>Your free printable calendar</h3>
        <p>Every date below on one page, with boxes to tick as you go. Nothing to sign up for.</p>
        <div class="calc-row"><a class="calc-print-btn" id="calc-free-btn" href="#">Print my calendar</a></div>
      </div>
    <div id="calc-dates">
      <h2>Your seed-starting dates</h2>
      <div class="table-wrap">
      <table class="timing-table city-table calc-table">
        <thead><tr><th>Crop</th><th>Start indoors</th><th>Plant outside</th></tr></thead>
        <tbody id="calc-indoor"></tbody>
      </table>
      </div>
      <h3>Sow these straight outside</h3>
      <p id="calc-outside"></p>
      <p class="table-note">Dates are targets, not deadlines. A week either way is fine.</p>
    </div>


    <p class="calc-links" id="calc-links"></p>
${ctaBox('your area')}
  </div>

  <h2>Why our dates are different</h2>
  <p>Most calculators count everything from your last frost date. That works for lettuce and broccoli, but tomatoes, peppers and basil need warm nights too, and in cool-spring places those come weeks later. In Seattle the last frost is around <strong>${md(seaLast)}</strong>, but nights don't stay warm enough for tomatoes until around <strong>${md(seaTom)}</strong>. Plant them on the frost date and they sit cold and stunted for weeks.</p>
  <p>So we time heat-loving crops to warm nights. We also count frost at 34°F, not 32°F, because frost settles in the coldest corners of a garden before the weather report says freezing. And if you like, we'll email you before each date, so it doesn't slip by.</p>

  <h2>Common questions</h2>
${faq.map((f) => `  <h3>${f.q}</h3>\n  <p>${f.a}</p>`).join('\n')}
  <p class="table-note">Frost history from <a href="https://open-meteo.com/" rel="noopener">Open-Meteo</a>. Prefer to browse? See the <a href="/planting-calendar/">planting calendars by city and state</a>, or read <a href="/blog/when-to-start-seeds-indoors.html">When to Start Seeds Indoors</a>.</p>
</article>

<style>
  .calc-form, .calc-remind { background: var(--card); border: 1px solid var(--line); border-radius: 20px; padding: 24px; margin: 0 0 24px; }
  .calc-form label { display: block; font-weight: 700; margin-bottom: 8px; }
  .calc-row { display: flex; gap: 8px; }
  .calc-row input { flex: 1; min-width: 0; font: inherit; font-size: 18px; padding: 14px 16px; border: 1px solid var(--line); border-radius: 12px; background: #fff; color: var(--ink); }
  .calc-row input:focus { outline: 2px solid var(--pine); outline-offset: 1px; }
  .calc-row button { font: inherit; font-weight: 700; font-size: 16px; padding: 14px 22px; border: 0; border-radius: 999px; background: var(--pine); color: #fff; cursor: pointer; white-space: nowrap; }
  .calc-row button:disabled { opacity: 0.6; cursor: default; }
  .calc-print-btn { display: block; text-align: center; flex: 1; font-weight: 700; font-size: 16px; padding: 14px 26px; border-radius: 999px; background: var(--pine); color: #fff !important; text-decoration: none; }
  .calc-locate { margin-top: 12px; padding: 0; border: 0; background: none; font: inherit; font-size: 15px; color: var(--pine); text-decoration: underline; cursor: pointer; }
  article.post-body .calc-status { margin: 8px 0 0; min-height: 1.4em; font-size: 15px; color: var(--ink-soft); }
  article.post-body .calc-where { font-size: 16px; color: var(--ink-soft); margin: 0 0 16px; }
  .calc-next { background: var(--pine); color: #fff; border-radius: 20px; padding: 24px; margin: 0 0 24px; }
  .calc-next span { display: block; font-size: 13px; font-weight: 700; letter-spacing: 0.06em; text-transform: uppercase; color: var(--gold); margin-bottom: 8px; }
  article.post-body .calc-next strong { display: block; color: #fff; font-family: 'DM Serif Display', Georgia, serif; font-weight: 400; font-size: 28px; line-height: 1.2; }
  article.post-body .calc-next p { margin: 8px 0 0; color: #D3E8DE; font-size: 16px; }
  .calc-table td.done { color: var(--ink-soft); }
  .calc-remind h3 { margin-top: 0; }
  .calc-remind.done .calc-row { display: none; }
  .calc-links { margin: 0 0 24px; }
  @media (max-width: 520px) { .calc-row { flex-direction: column; } }
  .calc-gate { background: var(--card); border: 2px solid var(--pine); border-radius: 20px; padding: 24px; margin: 0 0 24px; }
  .calc-gate h3, article.post-body .calc-gate h3 { margin-top: 0; }
  .calc-gate .calc-status:empty { display: none; }
  .calc-gate.done > :not(.calc-status) { display: none; }
  .calc-gate.done .calc-status { margin: 0; font-size: 20px; font-weight: 700; color: var(--pine); text-align: center; }
  #calc-print { display: none; flex-direction: column; font-family: 'DM Sans', system-ui, sans-serif; color: #2A1810; font-size: 10pt; line-height: 1.3; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  .pc-head { display: flex; justify-content: space-between; align-items: center; gap: 16px; border-bottom: 2px solid #1D6B57; padding-bottom: 8px; margin-bottom: 12px; }
  .pc-head h1 { font-family: 'DM Serif Display', Georgia, serif; font-weight: 400; font-size: 24pt; line-height: 1.05; margin: 0; color: #2A1810; }
  .pc-head h1 em { font-style: normal; color: #1D6B57; }
  .pc-head p { margin: 4px 0 0; color: #6B5446; font-size: 10pt; }
  .pc-brand { display: flex; align-items: center; gap: 7px; font-family: 'DM Serif Display', Georgia, serif; font-size: 15pt; color: #1D6B57; white-space: nowrap; }
  .pc-brand img { width: 30pt; height: 30pt; border-radius: 7pt; }
  .pc-grid { display: flex; gap: 0.35in; align-items: flex-start; } .pc-col { flex: 1; min-width: 0; }
  .pc-month { break-inside: avoid; margin: 0 0 calc(4px + var(--pad, 2px) * 2); }
  .pc-month h2 { display: inline-block; font-family: 'DM Serif Display', Georgia, serif; font-weight: 400; font-size: 13pt; line-height: 1.2; color: #fff; background: #1D6B57; border-radius: 999px; margin: 0 0 4px; padding: 1px 10px 2px; border: 0; }
  .pc-month ul { list-style: none; margin: 0; padding: 0; }
  .pc-month li { display: flex; gap: 6px; padding: var(--pad, 2px) 0; border-bottom: 0.5px solid #E6D6C4; }
  .pc-box { flex: none; width: 9pt; height: 9pt; border: 1px solid #1D6B57; border-radius: 2px; margin-top: 2pt; }
  .pc-day { flex: none; width: 4.2em; font-weight: 700; white-space: nowrap; }
  .pc-in { color: #C2512A; font-weight: 700; }
  .pc-month h2 small { font-family: 'DM Sans', system-ui, sans-serif; font-size: 8.5pt; opacity: 0.85; }
  .pc-key { margin: 0 0 12px; font-size: 9.5pt; color: #6B5446; }
  .pc-app { break-inside: avoid; margin-top: auto; display: flex; align-items: center; gap: 16px; background: #1D6B57; color: #F6EBDD; border-radius: 14px; padding: 14px 16px; }
  .pc-app > img { flex: none; width: 34pt; height: 34pt; border-radius: 8pt; }
  .pc-app .pc-msg { flex: 1; }
  .pc-app strong { display: block; font-family: 'DM Serif Display', Georgia, serif; font-weight: 400; font-size: 15pt; line-height: 1.15; color: #fff; }
  .pc-app strong span { color: #F1B13B; }
  .pc-app p { margin: 3px 0 0; font-size: 9.5pt; color: #D3E8DE; }
  .pc-qr { flex: none; text-align: center; font-size: 7.5pt; font-weight: 700; letter-spacing: 0.06em; color: #F1B13B; }
  .pc-qr img { display: block; width: 0.8in; height: 0.8in; background: #FFF8EF; padding: 5px; border-radius: 6px; margin-bottom: 3px; }
  #calc-print.pc-tight { font-size: 9.5pt; line-height: 1.2; }
  .pc-foot { margin-top: 6px; font-size: 8.5pt; color: #6B5446; text-align: center; }
  /* ?print=1 (the button in the calendar email): the calendar alone, as a
     sheet of paper, with a Print button above it. */
  body.pv { background: #EDE1D2; }
  body.pv > * { display: none !important; }
  body.pv > #pv-bar, body.pv > #calc-print { display: flex !important; }
  #pv-bar { display: none; justify-content: center; align-items: center; flex-wrap: wrap; gap: 12px 20px; padding: 20px 16px; font-family: 'DM Sans', system-ui, sans-serif; }
  #pv-bar button { font: inherit; font-weight: 700; font-size: 18px; padding: 14px 32px; border: 0; border-radius: 999px; background: var(--pine); color: #fff; cursor: pointer; }
  #pv-bar a { color: var(--pine); font-weight: 700; }
  body.pv #calc-print { box-sizing: border-box; width: 100%; max-width: 8.5in; min-height: 11in; margin: 0 auto 32px; padding: 0.5in; background: #fff; border-radius: 6px; box-shadow: 0 6px 24px rgba(42,24,16,0.15); }
  @media (max-width: 640px) {
    body.pv #calc-print { min-height: 0; padding: 20px 16px; border-radius: 0; }
    body.pv .pc-grid { flex-direction: column; gap: 0;align-items: stretch; }
    /* One column on a phone: a month cut by the page's column break reads as one again. */
    body.pv .pc-cont h2 { display: none; }
    body.pv .pc-col:first-child .pc-month:last-child { margin-bottom: 0; }
    body.pv .pc-head { flex-direction: column-reverse; align-items: flex-start; }
    body.pv .pc-qr { display: none; }
  }
  @media print {
    @page { size: letter; margin: 0; }
    body > * { display: none !important; }
    body > #calc-print { display: flex !important; }
    body.pv > #pv-bar { display: none !important; }
    body, body.pv { background: #fff !important; }
    /* No page margin (so no date and web address printed in the corners); the padding is the margin. */
    #calc-print, body.pv #calc-print { box-sizing: border-box; width: auto; height: 10.9in; min-height: 0; max-width: none; margin: 0; padding: 0.5in; box-shadow: none; border-radius: 0; }
  }
</style>
<script>
(function () {
  var C = ${JSON.stringify(data)};
  var WORKER = '${WORKER}';
  var MON = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
  var FULL = ['January','February','March','April','May','June','July','August','September','October','November','December'];
  var YEAR = ${YEAR};
  var $ = function (id) { return document.getElementById(id); };
  var current = null;
  function date(s) { return new Date(Number(s.slice(0, 4)), Number(s.slice(5, 7)) - 1, Number(s.slice(8, 10))); }
  function md(s) { return new Date(YEAR, Number(s.slice(0, 2)) - 1, Number(s.slice(3, 5))); }
  function short(md) { var d = date(md); return MON[d.getMonth()] + ' ' + d.getDate(); }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function miles(a, b) {
    var r = Math.PI / 180, h = Math.pow(Math.sin((b[0] - a[0]) * r / 2), 2) + Math.cos(a[0] * r) * Math.cos(b[0] * r) * Math.pow(Math.sin((b[1] - a[1]) * r / 2), 2);
    return 3958.8 * 2 * Math.asin(Math.sqrt(h));
  }
  function show(i, mi, zip, scroll) {
    var c = C[i];
    current = { c: c, zip: zip };
    $('calc-result').hidden = false;
    var place = c[0] + ', ' + c[1];
    var near = mi < 10 ? 'in and around ' + place : 'near ' + place;
    var where = mi < 10 ? place + ' and nearby' : 'the area near ' + place + ' (' + mi + ' miles away)';
    if (!c[8]) {
      $('calc-where').textContent = '';
      $('calc-next').innerHTML = '<span>Frost is rare here</span><strong>No frost date to count from</strong><p>Frost hardly ever comes ' + esc(near) + ', so planting there follows the seasons instead of a frost date: cool crops like lettuce and broccoli in fall and winter, tomatoes and peppers from late winter into spring. GardenWise plans this for your exact spot.</p>';
      $('calc-dates').hidden = true; $('calc-gate').hidden = true; $('calc-free').hidden = true;
      $('calc-links').innerHTML = '';
      return;
    }
    $('calc-dates').hidden = false; $('calc-gate').hidden = freePrint; $('calc-free').hidden = !freePrint;
    $('calc-free-btn').href = '/seed-starting-calculator/?ll=' + c[3] + ',' + c[4] + '&cal=1&print=1';
    $('calc-where').innerHTML = 'Dates for ' + esc(where) + '. Last spring frost around <strong>' + FULL[md(c[5]).getMonth()] + ' ' + md(c[5]).getDate() + '</strong>.';
    var indoor = c[8].filter(function (r) { return r[2]; }).sort(function (a, b) { return a[2] < b[2] ? -1 : 1; });
    var outside = c[8].filter(function (r) { return !r[2]; }).sort(function (a, b) { return a[3] < b[3] ? -1 : 1; });
    var today = new Date(); today.setHours(0, 0, 0, 0);
    var next = indoor.filter(function (r) { return date(r[2]) >= today; })[0];
    $('calc-next').innerHTML = next
      ? '<span>Next up</span><strong>Start ' + esc(next[1].toLowerCase()) + ' indoors around ' + FULL[date(next[2]).getMonth()] + ' ' + date(next[2]).getDate() + '</strong><p>They go outside around ' + short(next[3]) + '.</p>'
      : '<span>Seed starting is done for this spring</span><strong>Plant outside on the dates below</strong>';
    $('calc-indoor').innerHTML = indoor.map(function (r) {
      var past = date(r[2]) < today ? ' class="done"' : '';
      return '<tr><td' + past + '>' + esc(r[1]) + '</td><td' + past + '>' + short(r[2]) + '</td><td>' + short(r[3]) + '</td></tr>';
    }).join('');
    $('calc-outside').textContent = outside.map(function (r) { return r[1] + ' (' + short(r[3]) + ')'; }).join(', ') + '.';
    var links = [];
    $('calc-links').innerHTML = links.join('<br>');
    $('calc-gate').classList.remove('done'); $('calc-gate-status').textContent = '';
    try { history.replaceState(null, '', (zip ? '?zip=' + zip : location.pathname) + (freePrint ? (zip ? '&' : '?') + 'get=print' : '')); localStorage.setItem('gw-zip', zip || ''); } catch (e) {}
    // Only after a lookup they just asked for; a shared link opens at the top.
    if (scroll) $('calc-result').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
  function lookup(zip, scroll, then) {
    var status = $('calc-status');
    if (!/^\\d{5}$/.test(zip)) { status.textContent = 'Enter a 5-digit ZIP code.'; return; }
    status.textContent = 'Looking up ' + zip + '\\u2026';
    fetch('/seed-starting-calculator/zip/' + zip[0] + '.json').then(function (r) { return r.json(); }).then(function (m) {
      var hit = m[zip];
      if (!hit) { status.textContent = 'We couldn\\u2019t find ' + zip + '. Check the ZIP code and try again.'; return; }
      status.textContent = '';
      show(hit[0], hit[1], zip, scroll);
      if (then) then();
    }).catch(function () { status.textContent = 'Something went wrong. Please try again.'; });
  }
  // Unlocked by the calendar email's button (?cal=1). Remembered in this
  // browser, and also for this visit on its own: email apps' built-in
  // browsers often don't keep storage, and without this they'd be asked
  // for their email again.
  // Every date on the calendar, soonest first: [date, kind, crop].
  function calEvents(c) {
    var ev = [];
    c[8].forEach(function (r) {
      var crop = r[1].toLowerCase();
      if (r[2]) { ev.push([r[2], 'indoor', crop]); ev.push([r[3], 'plant', crop]); }
      else ev.push([r[3], /^(potatoes|sweetpotatoes|strawberries|garlic|asparagus|rhubarb)$/.test(r[0]) ? 'plant' : 'sow', crop]);
    });
    return ev.sort(function (a, b) { return a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0; });
  }
  function signup(email, calendar) {
    var c = current && current.c;
    var tz = 'America/New_York'; try { tz = Intl.DateTimeFormat().resolvedOptions().timeZone || tz; } catch (err) {}
    return fetch(WORKER + '/calculator', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: email, timezone: tz, place: c[0] + ', ' + c[1], lat: c[3], lon: c[4], frost: { last: c[5], first: c[6], warm: c[7] },
        crops: c[8].filter(function (r) { return r[2]; }).map(function (r) { return r[0]; }), calendar: calendar,
        events: calendar ? calEvents(c) : undefined })
    }).then(function (r) { return r.json(); }).then(function (res) { if (!res.ok) throw new Error(); return res; });
  }
  function renderCal() {
    var c = current && current.c; if (!c || !c[8]) return false;
    var ev = calEvents(c).map(function (e) {
      return [e[0], (e[1] === 'indoor' ? '<span class="pc-in">Start indoors:</span> ' : e[1] === 'plant' ? 'Plant outside: ' : 'Sow outside: ') + esc(e[2])];
    });
    var months = [], cur = null;
    ev.forEach(function (e) {
      var d = date(e[0]), key = e[0].slice(0, 7);
      if (!cur || cur.key !== key) { cur = { key: key, name: FULL[d.getMonth()] + (d.getFullYear() !== YEAR ? ' ' + d.getFullYear() : ''), items: [] }; months.push(cur); }
      cur.items.push('<li><span class="pc-box"></span><span class="pc-day">' + MON[d.getMonth()] + ' ' + d.getDate() + '</span><span>' + e[1] + '</span></li>');
    });
    var el = $('calc-print');
    if (!el) { el = document.createElement('div'); el.id = 'calc-print'; document.body.appendChild(el); }
    var last = md(c[5]);
    var icon = (document.querySelector('link[rel="icon"]') || {}).href || '';
    el.innerHTML = '<div class="pc-head"><div><h1>My ' + YEAR + ' <em>planting calendar</em></h1><p>' + esc(c[0] + ', ' + c[1]) + ' area \u00b7 last spring frost around ' + FULL[last.getMonth()] + ' ' + last.getDate() + '</p></div><div class="pc-brand"><img src="' + icon + '" alt="">GardenWise</div></div>'
      + '<p class="pc-key">Tick the boxes as you go (it\u2019s oddly satisfying). <span class="pc-in">Start indoors</span> means seed trays on a sunny windowsill. Every date is plus or minus a week, so no stress.</p>'
      + (function () {
        // Two even columns. A month heading counts as two lines; a month cut
        // by the column break carries on under "(continued)". Row spacing
        // then stretches so the lists fill the page.
        var total = months.reduce(function (n, m) { return n + m.items.length + 2; }, 0);
        var half = Math.ceil(total / 2), cols = [[], []], k = 0, used = 0;
        months.forEach(function (m) {
          var take = m.items;
          if (k === 0 && used + 2 + m.items.length > half) {
            var fit = half - used - 2;
            if (fit >= 2 && m.items.length - fit >= 2) {
              cols[0].push({ name: m.name, items: m.items.slice(0, fit) });
              cols[1].push({ name: m.name + ' <small>(continued)</small>', items: m.items.slice(fit), cont: true });
              k = 1; return;
            }
            if (used > 0 && used + 2 + m.items.length - half > half - used) k = 1;
          }
          cols[k].push({ name: m.name, items: take });
          if (k === 0) used += 2 + take.length;
        });
        var h = cols.map(function (col) { return col.reduce(function (n, m) { return n + m.items.length + 2; }, 0); });
        var html = cols.map(function (col) { return col.map(function (m) { return '<div class="pc-month' + (m.cont ? ' pc-cont' : '') + '"><h2>' + m.name + '</h2><ul>' + m.items.join('') + '</ul></div>'; }).join(''); });
        var rows = Math.max(h[0], h[1]);
        el.className = rows > 34 ? 'pc-tight' : '';
        // About 700px of the page is free for the lists; a plain row is ~18px.
        el.style.setProperty('--pad', Math.max(1, Math.min(7, (700 / rows - (rows > 34 ? 17 : 18)) / 2)).toFixed(1) + 'px');
        return '<div class="pc-grid"><div class="pc-col">' + html[0] + '</div><div class="pc-col">' + html[1] + '</div></div>';
      })()
      + '<div class="pc-app"><img src="' + icon + '" alt=""><div class="pc-msg"><strong>Never miss a date. <span>Get GardenWise free.</span></strong><p>We\u2019ll give you a friendly nudge before every date, tell you when to water based on your weather, and cheer you all the way to harvest.</p></div><div class="pc-qr"><img src="/img/app-qr.svg" alt="">SCAN ME</div></div>'
      + '<p class="pc-foot">Free on iPhone \u00b7 gardenwise.io</p>';
    return true;
  }
  // The icon and QR code are new images: wait for them (up to 3s), or the
  // print preview shows empty boxes.
  function whenImagesLoaded(then) {
    var imgs = [].slice.call($('calc-print').querySelectorAll('img')), left = imgs.length, done = false;
    var finish = function () { if (!done) { done = true; then(); } };
    if (!left) return finish();
    imgs.forEach(function (im) {
      if (im.complete && im.naturalWidth) { if (!--left) finish(); return; }
      im.addEventListener('load', function () { if (!--left) finish(); });
      im.addEventListener('error', function () { if (!--left) finish(); });
    });
    setTimeout(finish, 3000);
  }
  // The calendar is emailed: the button in that email confirms the address
  // and comes back here with ?cal=1, which unlocks printing on this browser.
  function openGate() {
    $('calc-gate').hidden = false;
  }
  $('calc-gate').addEventListener('submit', function (e) {
    e.preventDefault();
    var status = $('calc-gate-status'), input = $('calc-gate-email'), btn = this.querySelector('button'), form = this;
    var email = input.value.trim();
    if (!/^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/.test(email)) { status.textContent = 'That email doesn\\u2019t look quite right.'; input.focus(); return; }
    if (!current || !current.c[8]) return;
    btn.disabled = true; status.textContent = 'Sending\\u2026';
    signup(email, true).then(function () {
      btn.disabled = false; form.classList.add('done');
      status.textContent = 'Sent! Check your inbox \\ud83c\\udf31';
    }).catch(function () { btn.disabled = false; status.textContent = 'Something went wrong. Please try again.'; });
  });
  // ?get=print (from ads): no email box, just a Print button under the
  // dates, so the calendar is truly free. Its footer carries the QR code.
  function toFree() {
    if (!current || !current.c[8]) return;
    setTimeout(function () { $('calc-free').scrollIntoView({ behavior: 'smooth', block: 'center' }); }, 300);
  }
  $('calc-form').addEventListener('submit', function (e) { e.preventDefault(); lookup($('calc-zip').value.trim(), true, freePrint ? toFree : null); });
  $('calc-locate').addEventListener('click', function () {
    var status = $('calc-status');
    if (!navigator.geolocation) { status.textContent = 'Your browser can\\u2019t share a location. Enter your ZIP code instead.'; return; }
    status.textContent = 'Finding you\\u2026';
    navigator.geolocation.getCurrentPosition(function (p) {
      var here = [p.coords.latitude, p.coords.longitude], best = 0, bestMi = Infinity;
      C.forEach(function (c, i) { var mi = miles(here, [c[3], c[4]]); if (mi < bestMi) { best = i; bestMi = mi; } });
      status.textContent = '';
      show(best, Math.round(bestMi), '', true);
    }, function () { status.textContent = 'We couldn\\u2019t get your location. Enter your ZIP code instead.'; }, { maximumAge: 600000, timeout: 10000 });
  });
  var q; try { q = new URLSearchParams(location.search); } catch (e) { q = { get: function () { return null; } }; }
  var fromEmail = q.get('cal') === '1';
  var freePrint = q.get('get') === 'print';
  var ll = /^(-?\\d+(\\.\\d+)?),(-?\\d+(\\.\\d+)?)$/.exec(q.get('ll') || '');
  if (ll) {
    // From an email: the nearest city to the garden's spot.
    var here = [Number(ll[1]), Number(ll[3])], best = 0, bestMi = Infinity;
    C.forEach(function (c, i) { var mi = miles(here, [c[3], c[4]]); if (mi < bestMi) { best = i; bestMi = mi; } });
    show(best, Math.round(bestMi), '', false);
  } else {
    var start = q.get('zip') || ''; try { start = start || localStorage.getItem('gw-zip') || ''; } catch (e) {}
    // ?get=calendar: from the homepage's "Get my free calendar". Straight
    // to the email box (or the print button, if it's already unlocked).
    var wantCal = q.get('get') === 'calendar';
    if (/^\\d{5}$/.test(start)) {
      $('calc-zip').value = start;
      lookup(start, false, freePrint ? toFree : wantCal ? function () {
        if (!current || !current.c[8]) return;
        openGate();
        setTimeout(function () { $('calc-gate').scrollIntoView({ behavior: 'smooth', block: 'center' }); $('calc-gate-email').focus({ preventScroll: true }); }, 300);
      } : null);
    }
  }
  if (fromEmail && q.get('print') === '1' && current && current.c[8] && renderCal()) {
    // From the calendar email: straight to the calendar, ready to print.
    var bar = document.createElement('div'); bar.id = 'pv-bar';
    bar.innerHTML = '<button type="button">Print my calendar</button><a href="/seed-starting-calculator/?ll=' + current.c[3] + ',' + current.c[4] + '">Back to the calculator</a>';
    document.body.insertBefore(bar, document.body.firstChild);
    bar.querySelector('button').addEventListener('click', function () { window.print(); });
    document.body.classList.add('pv');
    window.scrollTo(0, 0);
    // Open the print window by itself once the fonts are in; if the
    // browser won't, the button above does it.
    var go = function () { whenImagesLoaded(function () { setTimeout(function () { try { window.print(); } catch (e) {} }, 300); }); };
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(go, go); else go();
  }
})();
</script>
`;
  const title = 'Seed-Starting Calculator: When to Start Seeds Indoors';
  const desc = 'Enter your ZIP code to see when to start tomatoes, peppers and more indoors, and when to plant each one outside. Free, from real frost history.';
  const url = `${SITE}/seed-starting-calculator/`;
  const jsonld = [
    { '@context': 'https://schema.org', '@type': 'WebApplication', name: 'GardenWise Seed-Starting Calculator', url, applicationCategory: 'LifestyleApplication', operatingSystem: 'Any', offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' } },
    { '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: faq.map((f) => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a } })) },
  ];
  fs.writeFileSync(path.join(CALC_DIR, 'index.html'), tagged(page({ title, desc, url, jsonld, body }), 'calculator'));
  buildCalendarLanding(body, data as CalRow[]);
}

// ---------------------------------------------------------------------------
// gardenwise.io/calendar: the January ad's landing page. One job: ZIP and
// email in, calendar out. It reuses the calculator's own data, ZIP lookup and
// printable calendar (cut from the calculator page built above), so the two
// can't drift apart. Also writes the city list for pdfs.ts, which prints
// /calendar/pdf/<city>.pdf (attached to the email, and "Save to phone").


type CalRow = [string, string, string, number, number, string | null, string | null, string | null, [string, string, string | null, string | null][] | 0];

function buildCalendarLanding(calcBody: string, data: CalRow[]): void {
  /** Set to the Meta Pixel ID (a number from Events Manager) to load the
   * pixel on the page and fire "Lead" on every sign-up. Empty: no pixel. */
  const META_PIXEL_ID = '1895161988224619';
  const cut = (from: string, to: string) => {
    const a = calcBody.indexOf(from), b = a < 0 ? -1 : calcBody.indexOf(to, a);
    if (a < 0 || b < 0) throw new Error(`calendar landing: can't find "${from}" in the calculator page`);
    return calcBody.slice(a, b);
  };
  const sharedJs = cut('  var C = ', '  function show(') + cut('  function calEvents(c)', '  function signup(') + cut('  function renderCal()', '  // The calendar is emailed:');
  const printCss = cut('  #calc-print { display: none;', '  /* ?print=1') + cut('  @media print {', '</style>');
  const DIR = path.join(ROOT, 'docs', 'calendar');
  fs.mkdirSync(DIR, { recursive: true });
  const withDates = data.filter((c) => c[8] && c[2]);
  fs.writeFileSync(path.join(__dirname, 'data', 'calendar-cities.json'), JSON.stringify(withDates.map((c) => ({ slug: c[2], lat: c[3], lon: c[4] }))));

  const icon = (HEAD_ASSETS.match(/<link rel="icon" href="([^"]+)"/) ?? [])[1] ?? '';
  const store = 'https://apps.apple.com/app/apple-store/id6817450373?pt=129534282&mt=8&ct=calendar-page';
  const pixel = META_PIXEL_ID
    ? `<script>!function(f,b,e,v,n,t,s){if(f.fbq)return;n=f.fbq=function(){n.callMethod?n.callMethod.apply(n,arguments):n.queue.push(arguments)};if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version='2.0';n.queue=[];t=b.createElement(e);t.async=!0;t.src=v;s=b.getElementsByTagName(e)[0];s.parentNode.insertBefore(t,s)}(window,document,'script','https://connect.facebook.net/en_US/fbevents.js');fbq('init','${META_PIXEL_ID}');fbq('track','PageView');</script>\n`
    : '';
  const appCard = (id = '') => `<div class="lp-app"${id ? ` id="${id}" hidden` : ''}><div class="lp-app-text"><strong>Paper lives on the fridge. Your phone lives in your pocket.</strong><p>GardenWise is the free app that taps you on the shoulder the morning each date comes up, and tells you when to water.</p></div><a class="lp-store" href="${store}"><img src="/img/app-store-badge.svg" alt="Download on the App Store"></a></div>`;
  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>Your ${YEAR} planting calendar, made for your ZIP code | GardenWise</title>
<meta name="description" content="Every date to start seeds, sow and plant out, worked out for your ZIP code. Free, emailed to you, ready to print.">
<meta name="robots" content="noindex">
<link rel="canonical" href="${SITE}/calendar">
${HEAD_ASSETS}${pixel}<style>
${fs.readFileSync(path.join(__dirname, 'calendar-landing.css'), 'utf8')}${printCss}</style>
</head>
<body class="lp">
<main id="lp-form">
<section class="lp-band">
  <div class="lp-in">
  <a class="lp-logo" href="/"><img src="${icon}" alt="">GardenWise</a>
  <div class="lp-grid">
    <div class="lp-top">
      <div class="lp-titles">
        <h1>Your ${YEAR} planting calendar, <em>made for your ZIP code.</em></h1>
      </div>
      <div class="lp-photo"><span class="lp-sticker" aria-hidden="true">Printable</span><img src="/img/calendar-fridge-full.jpg" width="895" height="1120" alt="A printed GardenWise planting calendar on a fridge"></div>
    </div>
    <form class="lp-card" id="lp-card" novalidate>
      <label for="lp-zip">ZIP code</label>
      <input id="lp-zip" name="zip" inputmode="numeric" pattern="[0-9]*" autocomplete="postal-code" maxlength="5" placeholder="e.g. 40202">
      <p class="lp-hint" id="lp-hint" aria-live="polite"></p>
      <label for="lp-email">Email</label>
      <input id="lp-email" name="email" type="email" autocomplete="email" placeholder="you@example.com">
      <button type="submit">Email me my free calendar</button>
      <p class="lp-small">Unsubscribe anytime.</p>
      <p class="lp-status" id="lp-status" role="status" aria-live="polite"></p>
    </form>
  </div>
  </div>
</section>
<div class="lp-in lp-below">
  ${appCard('lp-app-alt')}
  <div class="lp-tiles">
    <figure class="t-pine"><div class="arch"><img src="/img/v2/tomatoes.jpg" alt="" loading="lazy"></div><figcaption>Tomatoes</figcaption></figure>
    <figure class="t-mustard"><div class="arch"><img src="/img/v2/carrots.jpg" alt="" loading="lazy"></div><figcaption>Carrots</figcaption></figure>
    <figure class="t-blush"><div class="arch"><img src="/img/v2/strawberries.jpg" alt="" loading="lazy"></div><figcaption>Strawberries</figcaption></figure>
    <figure class="t-pea"><div class="arch"><img src="/img/v2/peppers.jpg" alt="" loading="lazy"></div><figcaption>Peppers</figcaption></figure>
  </div>
  <div class="lp-gift">
    <h2>Print it. Fridge it. Tick it off.</h2>
    <p>Every date for your garden on one page: when to start seeds indoors, when to sow and when to plant out. With boxes to tick as you go. It's oddly satisfying.</p>
  </div>
</div>
</main>
<section class="lp-done-head" id="lp-head">
  <div class="lp-in">
    <h2>Here's your calendar for the <span id="lp-place"></span> area.</h2>
    <p>It's in your inbox too, as a PDF.</p>
  </div>
</section>
<section class="lp-after" id="lp-after">
  <div class="lp-actions">
    <a class="lp-btn" id="lp-pdf" href="#" download>Save to phone (PDF)</a>
    <button type="button" class="lp-btn alt" id="lp-print">Print</button>
  </div>
  ${appCard()}
</section>
<footer class="lp-foot"><a href="/privacy.html">Privacy</a></footer>
<script>
(function () {
${sharedJs}${fs.readFileSync(path.join(__dirname, 'calendar-landing.js'), 'utf8')}})();
</script>
</body>
</html>
`;
  fs.writeFileSync(path.join(DIR, 'index.html'), html);
}
