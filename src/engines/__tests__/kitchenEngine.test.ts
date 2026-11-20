import { countNote, estimateLbs, formatDollars, measureFor, pickValue, seasonTotals, storageFor } from '../kitchenEngine';
import { KITCHEN } from '../../content/kitchen';
import { CROP_CATEGORY, CROP_META } from '../../cropMeta';
import { CropKey } from '../scheduleEngine';
import { GardenProfile } from '../../types';

function makeProfile(overrides: Partial<GardenProfile> = {}): GardenProfile {
  return {
    schemaVersion: 1,
    crops: [],
    plantedWeeks: {},
    sun: 'full',
    bedWidthFt: 4,
    bedLengthFt: 4,
    method: 'drip',
    location: null,
    weather: null,
    weatherFetchedAt: null,
    scheduledReminders: [],
    notificationsEnabled: true,
    savedAt: new Date().toISOString(),
    ...overrides,
  };
}

const FOOD = (Object.keys(CROP_META) as CropKey[]).filter((c) => c !== 'other' && CROP_CATEGORY[c] !== 'flower');

describe('kitchen content', () => {
  it('every food crop has a price, a way to log it, and a way to keep it', () => {
    for (const c of FOOD) {
      const k = KITCHEN[c];
      expect(k).toBeDefined();
      expect(k!.pricePerLb).toBeGreaterThan(0);
      expect(k!.pricePerLb).toBeLessThan(60);
      expect(measureFor(c)).not.toBeNull();
      expect(storageFor(c)?.length ?? 0).toBeGreaterThan(20);
    }
  });

  it('never uses em dashes', () => {
    for (const c of FOOD) expect(KITCHEN[c]!.keep ?? '').not.toMatch(/—/);
  });

  it('flowers and "Something else" have no price', () => {
    expect(pickValue({ crop: 'marigold', weightLbs: 2 })).toBe(0);
    expect(pickValue({ crop: 'other', weightLbs: 2 })).toBe(0);
  });
});

describe('money', () => {
  it('values a pick at the store price', () => {
    expect(pickValue({ crop: 'cucumbers', weightLbs: 2 })).toBeCloseTo(3.6);
  });

  it('formats dollars the way the app says them', () => {
    expect(formatDollars(0)).toBe('$0');
    expect(formatDollars(3.8)).toBe('$3.80');
    expect(formatDollars(84.4)).toBe('$84');
    expect(formatDollars(1234.6)).toBe('$1,235');
  });

  it('season totals count only this calendar year, top crops by value', () => {
    const p = makeProfile({
      harvests: [
        { id: '1', crop: 'tomatoes', weightLbs: 10, note: '', dateISO: new Date(2026, 6, 1).toISOString() },
        { id: '2', crop: 'basil', weightLbs: 1, note: '', dateISO: new Date(2026, 7, 1).toISOString() },
        { id: '3', crop: 'tomatoes', weightLbs: 50, note: '', dateISO: new Date(2025, 7, 1).toISOString() },
      ],
    });
    const t = seasonTotals(p, 2026);
    expect(t.lbs).toBe(11);
    expect(t.dollars).toBeCloseTo(25 + 30);
    expect(t.topCrops.map((c) => c.crop)).toEqual(['basil', 'tomatoes']);
    expect(seasonTotals(makeProfile(), 2026)).toEqual({ dollars: 0, lbs: 0, topCrops: [] });
  });
});

describe('logging by count', () => {
  it('estimates weight from a count', () => {
    expect(estimateLbs('cucumbers', { count: 4 })).toBeCloseTo(2.4);
    expect(estimateLbs('cucumbers', { count: 0 })).toBeNull();
    expect(estimateLbs('cucumbers', { scoop: 'bowl' })).toBeNull();
  });

  it('estimates weight from a scoop for greens and herbs', () => {
    expect(estimateLbs('spinach', { scoop: 'bowl' })).toBe(0.25);
    expect(estimateLbs('basil', { scoop: 'handful' })).toBe(0.06);
    expect(estimateLbs('spinach', { count: 3 })).toBeNull();
    expect(estimateLbs('marigold', { scoop: 'bowl' })).toBeNull();
  });

  it('writes a natural note', () => {
    expect(countNote('cucumbers', { count: 4 })).toBe('4 cucumbers');
    expect(countNote('tomatoes', { count: 1 })).toBe('1 tomato');
    expect(countNote('garlic', { count: 2 })).toBe('2 heads of garlic');
    expect(countNote('corn', { count: 3 })).toBe('3 ears of corn');
    expect(countNote('sweetpotatoes', { count: 5 })).toBe('5 sweet potatoes');
    expect(countNote('zucchini', { count: 2 })).toBe('2 zucchini');
    expect(countNote('spinach', { scoop: 'bowl' })).toBe('A bowl of spinach');
    expect(countNote('brusselssprouts', { scoop: 'handful' })).toBe('A handful of Brussels sprouts');
    expect(countNote('chard', { scoop: 'bigBowl' })).toBe('A big bowl of chard');
  });
});

describe('handful counts', () => {
  it('scales a handful estimate and names the count', () => {
    const { estimateLbs, countNote } = require('../kitchenEngine');
    const one = estimateLbs('chard', { scoop: 'handful' });
    expect(one).toBeGreaterThan(0);
    expect(estimateLbs('chard', { scoop: 'handful', count: 3 })).toBeCloseTo(one * 3, 2);
    expect(countNote('chard', { scoop: 'handful', count: 3 })).toBe('3 handfuls of chard');
    expect(countNote('chard', { scoop: 'handful', count: 1 })).toBe('A handful of chard');
  });
});
