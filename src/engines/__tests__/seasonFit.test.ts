import { FROST_TENDER_ANNUALS, plantingWarning, seasonFit, seasonNote } from '../seasonFit';
import { getTodayTasks, seasonOverTasks, toggleTask, nextFeeding, withAssumedPlantedDates } from '../taskEngine';
import { GardenProfile } from '../../types';

const frostDates = { lastFrostMonthDay: '04-05', firstFrostMonthDay: '11-20', isNorthernHemisphere: true, fetchedAt: '2026-01-01T00:00:00.000Z', method: 2 };

function profile(crop: any, plantedOn: Date | null, extra: Partial<GardenProfile> = {}): GardenProfile {
  return {
    schemaVersion: 1,
    crops: [crop],
    plantedWeeks: { [crop]: plantedOn ? 'w2' : 'w0' },
    plantedDates: plantedOn ? { [crop]: plantedOn.toISOString() } : {},
    sun: 'full', bedWidthFt: 4, bedLengthFt: 4, method: 'drip', lineSpacingIn: 12, emitterSpacingIn: 12, emitterGph: 0.5,
    location: null, weather: null, weatherFetchedAt: null, scheduledReminders: [], notificationsEnabled: true,
    savedAt: '2026-01-01T00:00:00.000Z', frostDates, ...extra,
  } as GardenProfile;
}

describe('seasonFit', () => {
  it('is fine for a summer crop planted in summer', () => {
    expect(seasonFit(profile('tomatoes', new Date(2026, 4, 1)), 'tomatoes', new Date(2026, 7, 1)).kind).toBe('ok');
  });

  it('flags zucchini planted too late to finish before the first frost', () => {
    const p = profile('zucchini', new Date(2026, 9, 25));
    expect(seasonFit(p, 'zucchini', new Date(2026, 10, 12)).kind).toBe('late');
    const note = seasonNote(p, 'zucchini', new Date(2026, 10, 12))!;
    expect(note.headline).toBe('Planted late');
    expect(note.detail).toContain('November 20');
    expect(note.detail).not.toMatch(/sprawl/);
  });

  it('flags a planting in the middle of frost season', () => {
    expect(seasonFit(profile('zucchini', new Date(2026, 11, 1)), 'zucchini', new Date(2026, 11, 2)).kind).toBe('frostSeason');
  });

  it('calls a planting a week or two before the last frost just early, then fine once frost has passed', () => {
    const p = profile('tomatoes', new Date(2026, 2, 25));
    expect(seasonFit(p, 'tomatoes', new Date(2026, 2, 30)).kind).toBe('early');
    expect(seasonFit(p, 'tomatoes', new Date(2026, 4, 1)).kind).toBe('ok');
  });

  it('ends the season once the first fall frost comes, even for a well-timed planting', () => {
    const p = profile('tomatoes', new Date(2026, 4, 1));
    const fit = seasonFit(p, 'tomatoes', new Date(2026, 11, 1));
    expect(fit.kind).toBe('over');
    expect(seasonNote(p, 'tomatoes', new Date(2026, 11, 1))!.headline).toBe("Season's over");
  });

  it('leaves frost-hardy crops and perennials alone', () => {
    expect(seasonFit(profile('kale', new Date(2026, 10, 1)), 'kale', new Date(2026, 11, 15)).kind).toBe('ok');
    expect(seasonFit(profile('lemon', new Date(2025, 4, 1)), 'lemon', new Date(2026, 11, 15)).kind).toBe('ok');
  });

  it('does nothing where there is no frost season at all', () => {
    const p = profile('zucchini', new Date(2026, 10, 1), { frostDates: { ...frostDates, lastFrostMonthDay: null, firstFrostMonthDay: null } as any });
    expect(seasonFit(p, 'zucchini', new Date(2026, 10, 12)).kind).toBe('ok');
  });

  it('still flags late summer crops in a mild winter with no measured first frost', () => {
    // Mild coastal climate: frost in early spring some years, but no reliable fall frost.
    const mild = { ...frostDates, lastFrostMonthDay: '03-05', firstFrostMonthDay: null } as any;
    for (const crop of ['tomatoes', 'zucchini']) {
      const p = profile(crop, new Date(2026, 9, 26), { frostDates: mild });
      expect(seasonFit(p, crop as any, new Date(2026, 10, 12)).kind).toBe('late');
      expect(seasonNote(p, crop as any, new Date(2026, 10, 12))!.detail).toContain('November 15');
    }
  });

  it('treats a January first frost like a mild winter: summer crops are done by mid-November', () => {
    const jan = { ...frostDates, lastFrostMonthDay: '02-20', firstFrostMonthDay: '01-12' } as any;
    const p = profile('zucchini', new Date(2026, 9, 26), { frostDates: jan });
    expect(seasonFit(p, 'zucchini', new Date(2026, 10, 12)).kind).toBe('late');
  });
});

describe('plantingWarning', () => {
  it('warns before saving zucchini in November, with the spring date', () => {
    const w = plantingWarning(profile('zucchini', null), 'zucchini', new Date(2026, 10, 12), new Date(2026, 10, 12))!;
    expect(w.title).toBe('Zucchini needs warm weather');
    expect(w.body).toMatch(/best time to plant is around (April|May)/);
  });

  it('says nothing for a planting that fits', () => {
    expect(plantingWarning(profile('zucchini', null), 'zucchini', new Date(2026, 4, 10), new Date(2026, 4, 10))).toBeNull();
  });
});

describe('season over on Home', () => {
  const today = new Date(2026, 11, 1);
  const p = profile('zucchini', new Date(2026, 4, 20));

  it('adds a "Clear out" task, and drops the summer growth tips', () => {
    const tasks = getTodayTasks(p, today);
    expect(tasks.map((t) => t.title)).toContain('Clear out Zucchini');
    expect(tasks.some((t) => t.id.startsWith('alert-zucchini-'))).toBe(false);
  });

  it('moves the crop back to not planted when the task is checked off', () => {
    const [task] = seasonOverTasks(p, today);
    const after = toggleTask(p, task.id);
    expect(after.plantedWeeks.zucchini).toBe('w0');
    expect(after.plantedDates?.zucchini).toBeUndefined();
    expect(after.crops).toContain('zucchini');
  });

  it('drops the summer tips for a late planting too', () => {
    const late = profile('zucchini', new Date(2026, 9, 25));
    expect(getTodayTasks(late, new Date(2026, 10, 12)).some((t) => t.id.startsWith('alert-zucchini-'))).toBe(false);
  });
});

describe('crops left on the default "1-4 wks ago" pick', () => {
  const today = new Date(2026, 10, 12);
  // Added in onboarding without tapping a pill: a pick but no date.
  const p = { ...profile('tomatoes', null), crops: ['tomatoes', 'zucchini'], plantedWeeks: {}, plantedDates: {} } as GardenProfile;

  it('get a best-guess date, so the season check can judge them', () => {
    const filled = withAssumedPlantedDates(p, today);
    expect(filled.plantedDates?.tomatoes).toBeDefined();
    expect(seasonNote(filled, 'tomatoes', today)?.headline).toBe('Planted late');
    expect(seasonNote(filled, 'zucchini', today)?.headline).toBe('Planted late');
  });

  it('leaves real dates and not-yet-planted crops alone', () => {
    const real = profile('tomatoes', new Date(2026, 4, 1));
    expect(withAssumedPlantedDates(real, today)).toBe(real);
    const notYet = profile('tomatoes', null);
    expect(withAssumedPlantedDates(notYet, today)).toBe(notYet);
  });
});

describe('blueberries added on a default pick', () => {
  const p = { ...profile('blueberries', null), plantedWeeks: { blueberries: 'y1' }, plantedDates: {} } as GardenProfile;

  it('in November: no feeding on Home, next one in spring', () => {
    const today = new Date(2026, 10, 12);
    const filled = withAssumedPlantedDates(p, today);
    expect(getTodayTasks(filled, today).some((t) => t.id.startsWith('feed-blueberries'))).toBe(false);
    const next = nextFeeding(filled, 'blueberries', today)!;
    expect(next.getFullYear()).toBe(2027);
    expect(next.getMonth()).toBe(3); // April, a week after the April 5 last frost
  });

  it('in June: the feeding is on Home', () => {
    const today = new Date(2026, 5, 10);
    const filled = withAssumedPlantedDates(p, today);
    expect(getTodayTasks(filled, today).some((t) => t.id.startsWith('feed-blueberries'))).toBe(true);
  });
});

describe('every summer crop, added on the default pick', () => {
  const crops = [...FROST_TENDER_ANNUALS];
  const added = (crop: any, today: Date) =>
    withAssumedPlantedDates({ ...profile(crop, null), plantedWeeks: {}, plantedDates: {} } as GardenProfile, today);

  it.each(crops)('%s added in November is flagged, with a heads-up', (crop) => {
    const today = new Date(2026, 10, 12);
    const p = added(crop, today);
    expect(seasonNote(p, crop, today)).not.toBeNull();
    expect(plantingWarning(p, crop, new Date(p.plantedDates![crop]!), today)).not.toBeNull();
  });

  it.each(crops)('%s added in May is fine', (crop) => {
    const today = new Date(2026, 4, 20);
    expect(seasonNote(added(crop, today), crop, today)).toBeNull();
  });

  it.each(crops)('%s added in January (frost season) is flagged', (crop) => {
    const today = new Date(2027, 0, 15);
    expect(seasonNote(added(crop, today), crop, today)).not.toBeNull();
  });
});

describe('winter daylight and fall planting', () => {
  const { suggestCrops } = require('../suggestions');
  const { shortestDayHours } = require('../plantingGuide');
  const base = { isNorthernHemisphere: true, fetchedAt: '2026-01-01T00:00:00.000Z', method: 2 };
  const sonoma = { ...base, lastFrostMonthDay: '02-15', firstFrostMonthDay: '12-06', latitude: 38.29 };
  const houston = { ...base, lastFrostMonthDay: '02-10', firstFrostMonthDay: '12-14', latitude: 29.76 };
  const outside = (f: any) => suggestCrops(f, [], new Date(2026, 10, 13))!.outside.map((x: any) => x.crop);

  it('knows which places keep 10+ hours of winter daylight', () => {
    expect(shortestDayHours(29.76)).toBeGreaterThan(10); // Houston
    expect(shortestDayHours(38.29)).toBeLessThan(10); // Sonoma
    expect(shortestDayHours(-29.76)).toBeCloseTo(shortestDayHours(29.76));
  });

  it('keeps Sonoma on its frost-timed fall list: short days stop growth from mid-November', () => {
    const list = outside(sonoma);
    expect(list).not.toContain('lettuce');
    expect(list).not.toContain('broccoli');
    expect(list.length).toBeGreaterThan(0);
  });

  it('keeps cool-season crops plantable through a Gulf Coast winter', () => {
    expect(outside(houston).length).toBe(6);
  });
});

describe('watering waits until something is planted', () => {
  const hasWater = (p: GardenProfile) => getTodayTasks(p, new Date(2026, 5, 10)).some((t) => t.id.startsWith('water-'));

  it('gives no watering task when every crop is still a plan', () => {
    const p = { ...profile('lettuce', null), crops: ['lettuce', 'tomatoes'], plantedWeeks: { lettuce: 'w0', tomatoes: 'w0' } } as GardenProfile;
    expect(hasWater(p)).toBe(false);
  });

  it('waters once a crop is planted', () => {
    expect(hasWater(profile('lettuce', new Date(2026, 5, 1)))).toBe(true);
  });
});

describe('rain and watering', () => {
  const { rainSkipText } = require('../taskEngine');
  const day = new Date(2026, 10, 15);
  const weather = (w: object) => ({ recentRainIn: 0, upcomingRainIn: 0, tempF: 55, forecastMaxTempF: 60, todayHighF: 60, todayLowF: 45, weatherCode: 61, rainLast3DaysIn: 0, rainWeekIn: 0, rainNext2DaysIn: 0, ...w });
  const garden = (w: object | null) => profile('lettuce', new Date(2026, 9, 20), { weather: w as any });
  const watering = (p: GardenProfile) => getTodayTasks(p, day).some((t) => t.id.startsWith('water-'));

  it('skips watering after a rainy weekend (Santa Rosa, Nov 13-15, 2026)', () => {
    const p = garden(weather({ recentRainIn: 1.05, rainLast3DaysIn: 1.82, rainWeekIn: 1.82, upcomingRainIn: 0.8, rainNext2DaysIn: 0.04 }));
    expect(watering(p)).toBe(false);
    expect(rainSkipText(p, day)).toBe('About 1.8 in of rain in the last few days. The soil is still wet, so skip watering today.');
  });

  it('skips when a soaking is on the way', () => {
    const p = garden(weather({ rainNext2DaysIn: 2.1 }));
    expect(watering(p)).toBe(false);
    expect(rainSkipText(p, day)).toContain('on the way');
  });

  it('still waters ahead of a storm in a heat wave', () => {
    expect(watering(garden(weather({ rainNext2DaysIn: 2.1, forecastMaxTempF: 95 })))).toBe(true);
  });

  it('skips when the week of light rain already covers the need', () => {
    const p = garden(weather({ rainLast3DaysIn: 0.3, rainWeekIn: 1.2 }));
    expect(watering(p)).toBe(false);
    expect(rainSkipText(p, day)).toContain('this week');
  });

  it('waters as usual after a sprinkle', () => {
    const p = garden(weather({ rainLast3DaysIn: 0.1, rainWeekIn: 0.1 }));
    expect(watering(p)).toBe(true);
    expect(rainSkipText(p, day)).toBeNull();
  });

  it('keeps the old behavior for a weather snapshot saved before the update', () => {
    expect(watering(garden({ recentRainIn: 1.2, upcomingRainIn: 0, tempF: 55, forecastMaxTempF: 60, todayHighF: 60, todayLowF: 45, weatherCode: 61 }))).toBe(true);
  });

  it('says nothing about rain when nothing is planted', () => {
    const p = { ...garden(weather({ rainLast3DaysIn: 1.8, rainWeekIn: 1.8 })), plantedWeeks: { lettuce: 'w0' }, plantedDates: {} } as GardenProfile;
    expect(rainSkipText(p, day)).toBeNull();
  });
});
