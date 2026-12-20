// pdfs.ts: prints docs/calendar/pdf/<city>.pdf for every city with a planting
// calendar, from the calculator's own print view, so the PDF matches what
// people print at home. Attached to the gardenwise.io/calendar email and
// behind its "Save to phone (PDF)" button.
//
// Run after build.ts (it writes data/calendar-cities.json):
//   npx tsx scripts/city-pages/pdfs.ts            every city
//   npx tsx scripts/city-pages/pdfs.ts louisville-ky   just these
//   npx tsx scripts/city-pages/pdfs.ts --missing       finish an interrupted run
// Needs Google Chrome. Serves docs/ on a local port while it runs.

import { execFileSync, spawn } from 'child_process';
import fs from 'fs';
import path from 'path';

const ROOT = path.join(__dirname, '..', '..');
const DOCS = path.join(ROOT, 'docs');
const OUT = path.join(DOCS, 'calendar', 'pdf');
const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const PORT = 8799;

const all: { slug: string; lat: number; lon: number }[] = JSON.parse(fs.readFileSync(path.join(__dirname, 'data', 'calendar-cities.json'), 'utf8'));
const args = process.argv.slice(2);
// --missing: only cities without a PDF yet (to finish an interrupted run).
const skipDone = args.includes('--missing');
const only = args.filter((a) => !a.startsWith('--'));
const cities = only.length ? all.filter((c) => only.includes(c.slug)) : all;

// The print view opens the print window by itself; headless Chrome would
// stall on it, so a temporary copy of the page switches that off.
const src = path.join(DOCS, 'seed-starting-calculator', 'index.html');
const tmp = path.join(DOCS, 'seed-starting-calculator', '_pdf.html');
fs.writeFileSync(tmp, fs.readFileSync(src, 'utf8').replace('<head>', '<head><script>window.print = function () {};</script>'));
fs.mkdirSync(OUT, { recursive: true });
const server = spawn('python3', ['-m', 'http.server', String(PORT), '--directory', DOCS], { stdio: 'ignore' });

(async () => {
  try {
    await new Promise((r) => setTimeout(r, 1000));
    let n = 0;
    for (const c of cities) {
      const file = path.join(OUT, `${c.slug}.pdf`);
      const ok = () => fs.existsSync(file) && fs.statSync(file).size > 10000;
      if (skipDone && ok()) { n++; continue; }
      // Chrome now and then exits with an error after writing the file, or
      // before: check the file, and try once more.
      for (let tries = 0; tries < 3 && !(tries > 0 && ok()); tries++) {
        fs.rmSync(file, { force: true });
        try {
          execFileSync(CHROME, ['--headless=new', '--disable-gpu', '--no-pdf-header-footer', '--virtual-time-budget=6000', `--print-to-pdf=${file}`,
            `http://localhost:${PORT}/seed-starting-calculator/_pdf.html?ll=${c.lat},${c.lon}&cal=1&print=1`], { stdio: 'ignore', timeout: 60000 });
        } catch { /* checked below */ }
        if (ok()) break;
      }
      if (!ok()) throw new Error(`no PDF for ${c.slug}`);
      if (++n % 25 === 0) console.log(`${n} of ${cities.length}`);
    }
    console.log(`printed ${n} calendars to docs/calendar/pdf`);
  } finally {
    server.kill();
    fs.rmSync(tmp, { force: true });
  }
})().catch((e) => { console.error(e.message); process.exit(1); });
