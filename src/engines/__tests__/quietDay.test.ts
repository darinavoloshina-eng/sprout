import { effectiveBackdate, DailyTask, isRestingPerennial, mergeWateringTasks, soilCheckTitle } from '../taskEngine';
import { computeSchedule } from '../scheduleEngine';
import { NEXT_ACTION, RESTING_ACTION } from '../../plantStageContent';

// TestFlight notes 2026-12-04.

const frostDates = { lastFrostMonthDay: '02-21', firstFrostMonthDay: '12-23', isNorthernHemisphere: true, fetchedAt: '2026-11-22T00:00:00Z' };

describe('a resting perennial is not a job', () => {
  const profile: any = { crops: ['blueberries', 'celery'], plantedWeeks: { blueberries: 'w8', celery: 'w8' }, frostDates };
  it('rests in winter, not in the growing season', () => {
    expect(isRestingPerennial(profile, 'blueberries', new Date(2026, 11, 4))).toBe(true);
    expect(isRestingPerennial(profile, 'blueberries', new Date(2026, 5, 1))).toBe(false);
  });
  it('works with an exact planting date too', () => {
    const dated = { ...profile, plantedDates: { blueberries: new Date(2024, 2, 1).toISOString() } };
    expect(isRestingPerennial(dated, 'blueberries', new Date(2026, 11, 4))).toBe(true);
  });
  it('never applies to annuals', () => {
    expect(isRestingPerennial(profile, 'celery', new Date(2026, 11, 4))).toBe(false);
  });
});

describe('soil check title', () => {
  const check = (crop: string) => ({ id: `treewater-${crop}-2026-12-04`, crop, title: `Water ${crop}`, detail: '' }) as unknown as DailyTask;
  it('only calls trees trees', () => {
    expect(soilCheckTitle([check('blueberries')])).toBe('Check your blueberries');
    expect(soilCheckTitle([check('blueberries'), check('raspberries')])).toBe('Check your berries');
    expect(soilCheckTitle([check('lemon')])).toBe('Check your tree');
    expect(soilCheckTitle([check('lemon'), check('figs')])).toBe('Check your trees');
    expect(soilCheckTitle([check('lemon'), check('blueberries')])).toBe('Check your trees and berries');
  });
  it('is what the Calendar shows as well', () => {
    expect(mergeWateringTasks([check('lemon'), check('blueberries')])[0].title).toBe('Check your trees and berries');
  });
});

it('weather notes are full sentences', () => {
  const base: any = { recentRainIn: 0, upcomingRainIn: 0, tempF: 60, forecastMaxTempF: 65, todayHighF: 65, todayLowF: 45, weatherCode: 0 };
  const alert = (w: any) => computeSchedule({ crops: ['celery'], sun: 'full', bedWidthFt: 4, bedLengthFt: 4, method: 'hand', weather: { ...base, ...w } } as any).weatherAlert;
  for (const a of [alert({ upcomingRainIn: 0.3 }), alert({ recentRainIn: 0.2 })]) expect(a).toMatch(/^[A-Z].*\.$/);
});

describe('the crop page never gives two answers about feeding', () => {
  const FED_PERENNIALS = ['lemon', 'lime', 'orange', 'kumquat', 'avocado', 'olive', 'pomegranate', 'blueberries', 'strawberries', 'apple', 'pear', 'plum', 'peach', 'cherry', 'figs', 'raspberries', 'blackberries', 'grapes'] as const;
  it.each(FED_PERENNIALS)('%s', (crop) => {
    const profile: any = { crops: [crop], plantedWeeks: { [crop]: 'w8' }, frostDates };
    expect(isRestingPerennial(profile, crop, new Date(2027, 0, 10))).toBe(true);
    expect(RESTING_ACTION[crop]).toMatch(/nothing to feed until spring/i);
    expect(NEXT_ACTION[crop]!.w8).not.toMatch(/\b(feed|fertiliz)/i);
  });
});

it("a tree's planted pick keeps up with its real planting date", () => {
  const today = new Date(2026, 11, 4);
  const planted = (crop: string, days: number) =>
    effectiveBackdate(
      { crops: [crop], plantedWeeks: { [crop]: 'w2' }, plantedDates: { [crop]: new Date(today.getTime() - days * 86400000).toISOString() } } as any,
      crop as any,
      today
    );
  expect([70, 120, 400, 900].map((d) => planted('lemon', d))).toEqual(['w8', 'm6', 'y1', 'y2']);
  expect(planted('broccoli', 120)).toBe('w8'); // has no longer picks to show
});
