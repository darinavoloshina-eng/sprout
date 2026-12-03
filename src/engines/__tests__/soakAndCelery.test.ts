import { rainSkipFor, soakHoldsDays } from '../scheduleEngine';
import { seedStartPlan } from '../plantingGuide';

// TestFlight note 2026-12-03: soil stays wet longer out of full sun, and
// celery's indoor start (Dec 13 for Santa Rosa) was a month early.

const weather = (rainByDayIn: number[], todayHighF = 75): any => ({
  recentRainIn: 0, upcomingRainIn: 0, tempF: todayHighF, forecastMaxTempF: todayHighF, todayHighF, todayLowF: 45, weatherCode: 0,
  rainLast3DaysIn: rainByDayIn.slice(0, 3).reduce((a, b) => a + b, 0),
  rainWeekIn: rainByDayIn.reduce((a, b) => a + b, 0),
  rainNext2DaysIn: 0,
  rainByDayIn,
});

describe('how long a soaking counts', () => {
  it('lasts longer out of full sun and in cool weather, shorter in a heat wave', () => {
    expect(soakHoldsDays('full', 75)).toBe(3);
    expect(soakHoldsDays('morning', 75)).toBe(5);
    expect(soakHoldsDays('shade', 75)).toBe(7);
    expect(soakHoldsDays('full', 60)).toBe(5);
    expect(soakHoldsDays('full', 95)).toBe(2);
  });

  it('skips watering in a shady bed four days after a soaking, but not in full sun', () => {
    const fourDaysAgo = weather([0, 0, 0, 0, 0.7, 0, 0]);
    expect(rainSkipFor(fourDaysAgo, 1.5, 'full')).toBeNull();
    expect(rainSkipFor(fourDaysAgo, 1.5, 'morning')).toMatchObject({ kind: 'soaked', withinDays: 5 });
    expect(rainSkipFor(fourDaysAgo, 1.5, 'shade')).toMatchObject({ kind: 'soaked', withinDays: 7 });
  });
});

describe('celery waits for milder nights', () => {
  it('starts indoors in January for Santa Rosa, 10 weeks before planting out', () => {
    const santaRosa = { lastFrostMonthDay: '02-21', firstFrostMonthDay: '12-23', isNorthernHemisphere: true, fetchedAt: '2026-11-22T00:00:00Z', method: 3, warmNightsMonthDay: '04-25' };
    const plan = seedStartPlan('celery', santaRosa, new Date(2026, 11, 3, 9))!;
    expect(plan.startIndoors.getMonth()).toBe(0); // January
    expect(Math.round((plan.transplant.getTime() - plan.startIndoors.getTime()) / (7 * 86400000))).toBe(10);
  });
});

import { soilSeasonCard } from '../taskEngine';

describe('"Get your soil ready" card', () => {
  const profile: any = {
    crops: ['tomatoes'],
    frostDates: { lastFrostMonthDay: '02-21', firstFrostMonthDay: '12-23', isNorthernHemisphere: true, fetchedAt: '2026-11-22T00:00:00Z' },
  };
  it('shows from six weeks before the last frost to two weeks after, until dismissed', () => {
    expect(soilSeasonCard(profile, new Date(2026, 11, 3))).toBeNull(); // December
    expect(soilSeasonCard(profile, new Date(2027, 0, 12))).not.toBeNull(); // 6 weeks before Feb 21
    expect(soilSeasonCard(profile, new Date(2027, 2, 7))).not.toBeNull(); // 2 weeks after
    expect(soilSeasonCard(profile, new Date(2027, 2, 9))).toBeNull();
    expect(soilSeasonCard({ ...profile, soilCardDismissed: '2027-02-21' }, new Date(2027, 1, 1))).toBeNull();
    expect(soilSeasonCard({ ...profile, crops: [] }, new Date(2027, 1, 1))).toBeNull();
  });
});
