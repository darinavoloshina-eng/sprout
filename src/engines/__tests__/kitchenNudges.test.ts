import { planAlmostReady, planKitchenNudges, planNudges, KITCHEN_HOUR } from '../nudgeEngine';
import { dateKey } from '../taskEngine';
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

// Mon Nov 16 2026. Radishes (4-week season, harvest from day 21) planted
// Sun Nov 1 open their harvest window Sun Nov 22.
const MON = new Date(2026, 10, 16, 10, 0);
const radishes = (planted = new Date(2026, 10, 1)) =>
  makeProfile({ crops: ['radishes'], plantedWeeks: { radishes: 'w2' }, plantedDates: { radishes: planted.toISOString() } });

describe('kitchen "almost ready" reminders', () => {
  it('fires the Thursday morning before a planted crop is ready, with its recipe', () => {
    const plan = planAlmostReady(radishes(), MON);
    expect(plan).toHaveLength(1);
    const n = plan[0];
    expect(n.fireAt).toEqual(new Date(2026, 10, 19, KITCHEN_HOUR));
    expect(n.fireAt.getDay()).toBe(4);
    expect(n.title).toBe('🧺 Your radishes are ready to pull');
    expect(n.recipeCrop).toBe('radishes');
    expect(n.id.startsWith('nudge-')).toBe(true); // cancelled with the rest on every resync
  });

  it('moves to Saturday when Thursday already has a garden notification', () => {
    const plan = planAlmostReady(radishes(), MON, new Set([dateKey(new Date(2026, 10, 19))]));
    expect(plan).toHaveLength(1);
    expect(plan[0].fireAt.getDay()).toBe(6);
  });

  it('is off when "Harvest and recipe ideas" is turned off', () => {
    expect(planKitchenNudges({ ...radishes(), kitchenRemindersEnabled: false }, MON)).toEqual([]);
  });

  it('says nothing for a crop that is not planted, or has no recipe', () => {
    expect(planAlmostReady(makeProfile({ crops: ['radishes'], plantedWeeks: { radishes: 'w0' } }), MON)).toEqual([]);
    expect(
      planAlmostReady(
        makeProfile({ crops: ['okra'], plantedWeeks: { okra: 'w2' }, plantedDates: { okra: new Date(2026, 8, 1).toISOString() } }),
        MON
      )
    ).toEqual([]);
  });

  it('sends at most one a week, each crop once', () => {
    const p = makeProfile({
      crops: ['radishes', 'lettuce'],
      plantedWeeks: { radishes: 'w2', lettuce: 'w2' },
      plantedDates: {
        radishes: new Date(2026, 10, 1).toISOString(),
        // lettuce: 8 weeks, harvest from day 36.4 -> about Nov 22 when planted Oct 17
        lettuce: new Date(2026, 9, 17).toISOString(),
      },
    });
    const plan = planAlmostReady(p, MON);
    const weeks = plan.map((n) => dateKey(new Date(n.fireAt.getFullYear(), n.fireAt.getMonth(), n.fireAt.getDate() - n.fireAt.getDay())));
    expect(new Set(weeks).size).toBe(plan.length);
    expect(new Set(plan.map((n) => n.recipeCrop)).size).toBe(plan.length);
  });

  it('never lands on the same day as another nudge in the full plan', () => {
    const plan = planNudges(radishes(), MON);
    const days = plan.map((n) => dateKey(n.fireAt));
    expect(new Set(days).size).toBe(days.length);
    expect(plan.some((n) => n.recipeCrop === 'radishes')).toBe(true);
  });
});

describe('weekend "ready to pick" reminders', () => {
  // Radishes planted Oct 28 are in their picking window Nov 18 to 25.
  const ready = () => radishes(new Date(2026, 9, 28));

  it('fires on Saturday morning when something is already ready to pick', () => {
    const plan = planKitchenNudges(ready(), MON);
    expect(plan.length).toBeGreaterThan(0);
    expect(plan[0].fireAt).toEqual(new Date(2026, 10, 21, KITCHEN_HOUR));
    expect(plan[0].title).toBe('🧺 Ready to pick: radishes');
    expect(plan[0].recipeCrop).toBe('radishes');
  });

  it('is at most one a week, and skips a week that already has an "almost ready" one', () => {
    const p = makeProfile({
      crops: ['radishes', 'beets'],
      plantedWeeks: { radishes: 'w2', beets: 'w2' },
      plantedDates: { radishes: new Date(2026, 9, 20).toISOString(), beets: new Date(2026, 9, 1).toISOString() },
    });
    const plan = planKitchenNudges(p, MON);
    const weeks = plan.map((n) => dateKey(new Date(n.fireAt.getFullYear(), n.fireAt.getMonth(), n.fireAt.getDate() - n.fireAt.getDay())));
    expect(new Set(weeks).size).toBe(plan.length);
  });

  it('stays off when "Harvest and recipe ideas" is turned off', () => {
    expect(planKitchenNudges({ ...ready(), kitchenRemindersEnabled: false }, MON)).toEqual([]);
  });
});
