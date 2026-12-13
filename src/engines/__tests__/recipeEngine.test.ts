import { dailyRecipe, isReadyToPick, recipePool } from '../recipeEngine';
import { ALL_RECIPES, RECIPES, recipeById, recipeFor, recipeId, recipesFor } from '../../content/recipes';
import { GardenProfile } from '../../types';
import { CROP_META, CROP_CATEGORY } from '../../cropMeta';
import { CropKey } from '../scheduleEngine';

function makeProfile(overrides: Partial<GardenProfile> = {}): GardenProfile {
  return {
    schemaVersion: 1,
    crops: [],
    plantedWeeks: {},
    sun: 'full',
    bedWidthFt: 4,
    bedLengthFt: 4,
    method: 'drip',
    lineSpacingIn: 12,
    emitterSpacingIn: 12,
    emitterGph: 0.5,
    location: null,
    weather: null,
    weatherFetchedAt: null,
    scheduledReminders: [],
    notificationsEnabled: true,
    savedAt: new Date().toISOString(),
    ...overrides,
  };
}

const NOV_19 = new Date(2026, 10, 19);

describe('recipe content', () => {
  it('has one recipe per crop, each for a real, non-flower crop', () => {
    const crops = RECIPES.map((r) => r.crop);
    expect(new Set(crops).size).toBe(crops.length);
    for (const c of crops) {
      expect(CROP_META[c]).toBeDefined();
      expect(CROP_CATEGORY[c]).not.toBe('flower');
    }
  });

  it('every recipe is complete', () => {
    for (const r of ALL_RECIPES) {
      expect(r.title.length).toBeGreaterThan(3);
      expect(r.time).toMatch(/min|hr/);
      expect(r.serves.length).toBeGreaterThan(3);
      expect(r.intro.length).toBeGreaterThan(0);
      expect(r.ingredients.length).toBeGreaterThan(2);
      expect(r.ingredients.some((i) => i.from)).toBe(true);
      expect(r.steps.length).toBeGreaterThan(2);
      expect(r.keep.length).toBeGreaterThan(10);
      expect(r.harvestMonths.length).toBeGreaterThan(0);
      for (const m of r.harvestMonths) expect(m >= 1 && m <= 12).toBe(true);
    }
  });

  it('never uses em dashes or leftover markdown', () => {
    for (const r of ALL_RECIPES) {
      const all = [r.title, r.keep, ...r.intro, ...r.steps, ...r.ingredients.map((i) => i.text)].join(' ');
      expect(all).not.toMatch(/[—*#]/);
    }
  });

  it('recipeFor finds by crop', () => {
    expect(recipeFor('tomatoes')?.title).toBe('Cherry tomatoes on goat cheese toast');
    expect(recipeFor('marigold')).toBeNull();
    expect(recipeFor('other')).toBeNull();
  });
});

describe('extra recipes', () => {
  it('have unique ids, a star recipe for their crop, and a photo', () => {
    const ids = ALL_RECIPES.map(recipeId);
    expect(new Set(ids).size).toBe(ids.length);
    const src: string = require('fs').readFileSync(require('path').join(__dirname, '../../content/recipePhotos.ts'), 'utf8');
    for (const r of ALL_RECIPES.filter((x) => x.id)) {
      expect(recipeFor(r.crop)).not.toBeNull();
      expect(src).toContain(`'${r.id}': require('../../assets/recipes/${r.id}.jpg')`);
      expect(require('fs').existsSync(require('path').join(__dirname, `../../../assets/recipes/${r.id}.jpg`))).toBe(true);
    }
  });

  it('recipeById finds extras, and a crop still finds its star', () => {
    expect(recipeById('tomatoes')?.title).toBe('Cherry tomatoes on goat cheese toast');
    expect(recipeById('kale-2')?.crop).toBe('kale');
    expect(recipesFor('tomatoes')[0]).toBe(recipeFor('tomatoes'));
    expect(recipesFor('tomatoes').length).toBeGreaterThan(1);
  });

  it('Home works through a crop\'s recipes instead of repeating one', () => {
    const profile = makeProfile({ crops: ['tomatoes', 'beans'] as CropKey[] });
    const titles = new Set<string>();
    for (let d = 0; d < 40; d++) {
      const r = dailyRecipe(profile, new Date(2026, 7, 1 + d));
      if (r?.crop === 'tomatoes') titles.add(r.title);
    }
    expect(titles.size).toBe(recipesFor('tomatoes').length);
  });
});

describe('dailyRecipe', () => {
  it('prefers a crop that is ready to pick', () => {
    const p = makeProfile({ crops: ['kale', 'tomatoes'], plantedWeeks: { kale: 'w8', tomatoes: 'w0' } });
    const pool = recipePool(p, NOV_19).map((r) => r.crop);
    expect(pool[0]).toBe('kale');
  });

  it('rotates between at least two recipes, so one ready crop does not repeat daily', () => {
    const p = makeProfile({ crops: ['kale'], plantedWeeks: { kale: 'w8' } });
    const pool = recipePool(p, NOV_19);
    expect(pool.length).toBeGreaterThanOrEqual(2);
    expect(pool[0].crop).toBe('kale');
  });

  it('is the same all day and never the same two days in a row', () => {
    const p = makeProfile({ crops: ['kale', 'spinach', 'garlic'], plantedWeeks: { kale: 'w8', spinach: 'w4', garlic: 'w2' } });
    const morning = new Date(2026, 10, 19, 7, 0);
    const night = new Date(2026, 10, 19, 23, 30);
    expect(dailyRecipe(p, morning)?.crop).toBe(dailyRecipe(p, night)?.crop);
    let prev: CropKey | undefined;
    for (let d = 1; d <= 60; d++) {
      const day = new Date(2026, 9, d);
      const r = dailyRecipe(p, day)!;
      expect(r).not.toBeNull();
      if (prev) expect(r.crop).not.toBe(prev);
      prev = r.crop;
    }
  });

  it('uses crops picked this season before the rest of the garden', () => {
    const p = makeProfile({
      crops: ['tomatoes', 'garlic'],
      plantedWeeks: { tomatoes: 'w2', garlic: 'w2' },
      harvests: [
        { id: 'h1', crop: 'beets', weightLbs: 1, note: '', dateISO: new Date(2026, 5, 1).toISOString() },
        { id: 'h2', crop: 'peas', weightLbs: 1, note: '', dateISO: new Date(2025, 5, 1).toISOString() },
      ],
    });
    const pool = recipePool(p, NOV_19).map((r) => r.crop);
    expect(pool[0]).toBe('beets');
    expect(pool).not.toContain('peas'); // last year's pick doesn't count
  });

  it('with nothing in the garden, shows what is in season (and flips for the southern hemisphere)', () => {
    const north = recipePool(makeProfile(), NOV_19).map((r) => r.crop);
    expect(north).not.toContain('strawberries');
    expect(north.every((c) => recipeFor(c)!.harvestMonths.includes(11))).toBe(true);
    const south = recipePool(makeProfile({ location: { lat: -33.9, lon: 151.2, label: 'Sydney' } }), NOV_19).map((r) => r.crop);
    expect(south.every((c) => recipeFor(c)!.harvestMonths.includes(5))).toBe(true);
  });

  it('ignores crops without a recipe and "other"', () => {
    const p = makeProfile({ crops: ['other', 'marigold'], plantedWeeks: { marigold: 'w8' } });
    const r = dailyRecipe(p, NOV_19);
    expect(r).not.toBeNull();
    expect(['other', 'marigold']).not.toContain(r!.crop);
  });
});

describe('garden ingredients', () => {
  it('every garden ingredient shows a crop with a photo', () => {
    const { ingredientCrop } = require('../recipeEngine');
    // Photos can't load under Jest, so read which crops have one from the map's source.
    const src: string = require('fs').readFileSync(require('path').join(__dirname, '../../cropPhotos.ts'), 'utf8');
    const withPhoto = new Set(Array.from(src.matchAll(/^  (\w+): require\(/gm)).map((m) => m[1]));
    const { ALL_RECIPES } = require('../../content/recipes');
    const seen: string[] = [];
    for (const r of ALL_RECIPES) {
      for (const i of r.ingredients.filter((x: { from?: string }) => x.from)) {
        const crop = ingredientCrop(i.text, r.crop);
        seen.push(`${i.text} -> ${crop}`);
        expect(withPhoto.has(crop)).toBe(true);
      }
    }
    expect(seen.length).toBeGreaterThan(30);
  });
});

describe('isReadyToPick', () => {
  const longAgo = new Date(2024, 3, 1).toISOString();

  it('never calls established perennials ready outside their harvest months', () => {
    const p = makeProfile({
      crops: ['blueberries', 'asparagus'],
      plantedWeeks: { blueberries: 'w8', asparagus: 'w8' },
      plantedDates: { blueberries: longAgo, asparagus: longAgo },
    });
    expect(isReadyToPick(p, 'blueberries', NOV_19)).toBe(false);
    expect(isReadyToPick(p, 'asparagus', NOV_19)).toBe(false);
  });

  it('calls a mature perennial ready in its harvest months, but not in its first year', () => {
    const july = new Date(2026, 6, 10);
    const mature = makeProfile({ crops: ['blueberries'], plantedWeeks: { blueberries: 'w8' }, plantedDates: { blueberries: longAgo } });
    const months = recipeFor('blueberries')!.harvestMonths;
    expect(isReadyToPick(mature, 'blueberries', july)).toBe(months.includes(7));
    const young = makeProfile({
      crops: ['blueberries'],
      plantedWeeks: { blueberries: 'w8' },
      plantedDates: { blueberries: new Date(2026, 1, 1).toISOString() },
    });
    expect(isReadyToPick(young, 'blueberries', july)).toBe(false);
  });
});

describe('isReadyToPick for slow annuals (TestFlight 2026-11-20)', () => {
  it('does not call garlic or celery ready just because they went in 8+ weeks ago', () => {
    const tenWeeksAgo = new Date(NOV_19.getTime() - 70 * 86400000).toISOString();
    const p = makeProfile({
      crops: ['garlic', 'celery'],
      plantedWeeks: { garlic: 'w8', celery: 'w8' },
      plantedDates: { garlic: tenWeeksAgo, celery: tenWeeksAgo },
    });
    expect(isReadyToPick(p, 'garlic', NOV_19)).toBe(false);
    expect(isReadyToPick(p, 'celery', NOV_19)).toBe(false);
  });
});
