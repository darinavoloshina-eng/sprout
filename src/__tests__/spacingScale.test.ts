import { readdirSync, readFileSync } from 'fs';
import { join } from 'path';
import { page, sectionHeading, space } from '../theme';

// Every page follows one spacing scale (see `space` in theme.ts). This reads
// the style sheets themselves, so a new page can't quietly drift off it.
const ON_SCALE = new Set([0, 4, 8, 12, 16, 24, 32]);

// Controls drawn to fixed sizes and the calendar's grid, where the numbers
// are part of a drawing rather than space between things.
const DRAWN =
  /^(switch|knob|knobOn|toggle|toggleBtn|week\w*|day(?!Header)\w*|dot\w*|season(?!LockCard)\w*|legend\w*|monthNavArrow|shot|plantedPanel|stepNum|checkbox|tabBar|doneBar|saveTag|statTileRow|seedHead)$/;

const ROOT = join(__dirname, '..');
const FILES = [
  ...readdirSync(join(ROOT, 'screens')).filter((f) => f.endsWith('.tsx')).map((f) => join(ROOT, 'screens', f)),
  join(ROOT, 'components', 'ui.tsx'),
  join(ROOT, 'components', 'Suggestions.tsx'),
];

it.each(FILES.map((f) => [f.split('/').pop()!, f]))('%s keeps to the spacing scale', (_name, file) => {
  const src = readFileSync(file, 'utf8');
  const sheet = src.slice(src.lastIndexOf('StyleSheet.create'));
  const off: string[] = [];
  let style = '';
  for (const line of sheet.split('\n')) {
    style = line.match(/^ {2}(\w+): \{/)?.[1] ?? style;
    if (DRAWN.test(style) || line.trim().startsWith('//')) continue;
    for (const m of line.matchAll(/\b((?:margin|padding)\w*|gap|rowGap|columnGap): (-?[\d.]+)(?![\d.%])/g)) {
      if (!ON_SCALE.has(Math.abs(Number(m[2])))) off.push(`${style}.${m[1]}: ${m[2]}`);
    }
  }
  expect(off).toEqual([]);
});

it('a section starts 24 below the last block, and its heading sits 8 above what it introduces', () => {
  expect(page.gap + sectionHeading.marginTop).toBe(space.xl);
  expect(page.gap + sectionHeading.marginBottom).toBe(space.sm);
});
