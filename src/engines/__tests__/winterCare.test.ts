import { getTasksForDate, getTodayTasks } from '../taskEngine';
import { GardenProfile } from '../../types';
import { WeatherSnapshot } from '../scheduleEngine';

// Jan 23 2027 is a Saturday; Jan 20 a Wednesday.
const SAT = new Date(2027, 0, 23, 9);
const WED = new Date(2027, 0, 20, 9);
const NOV_1 = new Date(2026, 10, 1).toISOString();

function weather(tonightLowF: number): WeatherSnapshot {
  return {
    recentRainIn: 0,
    upcomingRainIn: 0,
    tempF: 40,
    forecastMaxTempF: 50,
    todayHighF: 50,
    todayLowF: 35,
    weatherCode: 0,
    tonightLowF,
  };
}

function makeProfile(overrides: Partial<GardenProfile> = {}): GardenProfile {
  return {
    schemaVersion: 1,
    crops: ['collards', 'chard', 'peppers'],
    plantedWeeks: { collards: 'w8', chard: 'w8', peppers: 'w0' },
    plantedDates: { collards: NOV_1, chard: NOV_1 },
    sun: 'full',
    bedWidthFt: 4,
    bedLengthFt: 4,
    method: 'drip',
    location: null,
    weather: weather(40),
    weatherFetchedAt: null,
    scheduledReminders: [],
    notificationsEnabled: true,
    savedAt: NOV_1,
    isPro: true,
    ...overrides,
  };
}

const find = (tasks: { id: string }[], prefix: string) => tasks.filter((t) => t.id.startsWith(prefix));

describe('frost protection', () => {
  it('names only the planted crops tonight’s low will hurt', () => {
    const [task] = find(getTodayTasks(makeProfile({ weather: weather(26) }), WED), 'frost-') as any[];
    expect(task.detail).toContain("Tonight's low is 26°F");
    expect(task.detail).toContain('Cover chard with');
    expect(task.detail).not.toContain('Collard'); // hardy to 20°F
    expect(task.detail).not.toContain('Peppers'); // not planted yet
  });

  it('covers the hardy greens too in a hard freeze', () => {
    const [task] = find(getTodayTasks(makeProfile({ weather: weather(18) }), WED), 'frost-') as any[];
    expect(task.detail).toContain('Cover collard greens and chard');
  });

  it('says nothing on a mild night, and warns free users too', () => {
    expect(find(getTodayTasks(makeProfile(), WED), 'frost-')).toHaveLength(0);
    expect(find(getTodayTasks(makeProfile({ weather: weather(18), isPro: false }), WED), 'frost-')).toHaveLength(1);
  });

  it("matches on today's calendar cell", () => {
    expect(find(getTasksForDate(makeProfile({ weather: weather(26) }), WED, WED), 'frost-')).toHaveLength(1);
  });
});

describe('weekly greens picking', () => {
  it('shows one combined task on Saturdays', () => {
    const tasks = find(getTodayTasks(makeProfile(), SAT), 'pickgreens-') as any[];
    expect(tasks).toHaveLength(1);
    expect(tasks[0].title).toBe('Pick your chard and collard greens');
  });

  it('is only on Saturdays, and shows ahead on the calendar', () => {
    expect(find(getTodayTasks(makeProfile(), WED), 'pickgreens-')).toHaveLength(0);
    expect(find(getTasksForDate(makeProfile(), SAT, WED), 'pickgreens-')).toHaveLength(1);
  });

  it('waits until the greens are big enough to pick', () => {
    const justPlanted = makeProfile({ plantedDates: { collards: new Date(2027, 0, 10).toISOString(), chard: new Date(2027, 0, 10).toISOString() } });
    expect(find(getTodayTasks(justPlanted, SAT), 'pickgreens-')).toHaveLength(0);
  });
});

describe('one card for picking', () => {
  const withLettuce = () =>
    makeProfile({
      crops: ['collards', 'chard', 'lettuce', 'broccoli'],
      plantedWeeks: { collards: 'w8', chard: 'w8', lettuce: 'w8', broccoli: 'w8' },
      plantedDates: { collards: NOV_1, chard: NOV_1, lettuce: new Date(2026, 9, 1).toISOString(), broccoli: new Date(2026, 8, 1).toISOString() },
    });

  it('folds the crop harvest alerts and the greens task into one task with a line each', () => {
    const tasks = getTodayTasks(withLettuce(), SAT) as any[];
    const picks = find(tasks, 'pick-') as any[];
    expect(picks).toHaveLength(1);
    expect(picks[0].title).toBe('Pick from your garden');
    expect(picks[0].lines.map((l: any) => l.label)).toEqual(expect.arrayContaining(['Lettuce', 'Broccoli', 'Chard and collard greens']));
    expect(find(tasks, 'pickgreens-')).toHaveLength(0);
    expect(tasks.some((t) => t.id.startsWith('alert-') && t.category === 'harvest')).toBe(false);
  });

  it('leaves a single picking task as it is', () => {
    const tasks = getTodayTasks(withLettuce(), WED) as any[];
    // Wednesday: no greens task, but lettuce and broccoli are both ready.
    expect(find(tasks, 'pick-')).toHaveLength(1);
    const onlyLettuce = makeProfile({ crops: ['lettuce'], plantedWeeks: { lettuce: 'w8' }, plantedDates: { lettuce: new Date(2026, 9, 1).toISOString() } });
    const t = getTodayTasks(onlyLettuce, WED);
    expect(find(t, 'pick-')).toHaveLength(0);
    expect(t.find((x) => x.id.startsWith('alert-lettuce-'))?.title).toBe('Pick your lettuce');
  });

  it("never mentions warm weather in winter's lettuce tip", () => {
    const t = getTodayTasks(makeProfile({ crops: ['lettuce'], plantedWeeks: { lettuce: 'w8' }, plantedDates: { lettuce: new Date(2026, 9, 1).toISOString() } }), WED);
    expect(t.find((x) => x.id.startsWith('alert-lettuce-'))?.detail).not.toMatch(/warm/);
  });

  it('drops off the calendar once checked', () => {
    const p = withLettuce();
    const id = find(getTasksForDate(p, SAT, SAT), 'pick-')[0].id;
    const done = { ...p, taskCompletions: { [id]: SAT.toISOString() } };
    expect(find(getTasksForDate(done, SAT, SAT), 'pick-')).toHaveLength(0);
  });
});

describe('no warm-weather talk in winter', () => {
  const greens = ['lettuce', 'spinach', 'arugula', 'bokchoy', 'cilantro', 'dill'] as const;
  const winterGreens = (w: WeatherSnapshot, bucket: 'w4' | 'w8') =>
    makeProfile({
      crops: [...greens],
      plantedWeeks: Object.fromEntries(greens.map((c) => [c, bucket])) as any,
      plantedDates: {},
      weather: w,
    });

  it('keeps heat, warm spells and bolting out of every task on a cold day', () => {
    for (const bucket of ['w4', 'w8'] as const) {
      for (const day of [SAT, WED]) {
        for (const t of getTodayTasks(winterGreens(weather(30), bucket), day) as any[]) {
          const text = [t.title, t.detail, ...(t.lines ?? []).map((l: any) => l.text)].join(' ');
          expect(text).not.toMatch(/warm|heat|hot\b|summer|bolt/i);
        }
      }
    }
  });

  it('still warns about bolting when the forecast is hot', () => {
    const hot = { ...weather(60), forecastMaxTempF: 88 };
    const p = makeProfile({ crops: ['spinach'], plantedWeeks: { spinach: 'w8' }, plantedDates: {}, weather: hot });
    const tasks = getTodayTasks(p, WED);
    expect(tasks.some((t) => t.title === 'Pick your spinach soon or give it shade' && /88°F/.test(t.detail))).toBe(true);
  });

  it('puts the heat warning on the combined pick card', () => {
    const hot = { ...weather(60), forecastMaxTempF: 88 };
    const p = makeProfile({ crops: ['lettuce', 'spinach'], plantedWeeks: { lettuce: 'w8', spinach: 'w8' }, plantedDates: {}, weather: hot });
    const [card] = find(getTodayTasks(p, WED), 'pick-') as any[];
    expect(card.lines).toHaveLength(2);
    expect(card.lines.every((l: any) => /give it shade/.test(l.text))).toBe(true);
  });
});
