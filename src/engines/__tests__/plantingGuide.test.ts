import { seedStartPlan, plantingGuidanceFor } from '../plantingGuide';
import { CROP_META } from '../../cropMeta';
import { CropKey } from '../scheduleEngine';
import { FrostEstimate } from '../../types';

function makeFrostDates(
  lastFrostMonthDay: string,
  firstFrostMonthDay: string | null = null,
  isNorthernHemisphere = true
): FrostEstimate {
  return {
    lastFrostMonthDay,
    firstFrostMonthDay,
    isNorthernHemisphere,
    fetchedAt: new Date().toISOString(),
  };
}

describe('plantingGuidanceFor', () => {
  it('gives generic, date-free guidance with no frost estimate', () => {
    const guidance = plantingGuidanceFor('tomatoes', null);
    expect(guidance.headline).toBe('Not planted yet');
    expect(guidance.detail).toContain('Add your location in Settings');
    expect(guidance.isPastDue).toBe(false);
  });

  it('computes an outdoor planting date after last frost for a warm-season crop', () => {
    // Tomatoes: outdoor 1 week after last frost.
    const frostDates = makeFrostDates('05-01');
    const now = new Date(2024, 3, 1); // well before last frost
    const guidance = plantingGuidanceFor('tomatoes', frostDates, now);
    expect(guidance.headline).toBe('Plant Tomatoes around May 8');
    expect(guidance.detail).toContain('Start seeds indoors');
    expect(guidance.isPastDue).toBe(false);
  });

  it('computes an outdoor planting date before last frost for a cold-tolerant crop', () => {
    // Carrots: outdoor 2 weeks before last frost, direct sow only.
    const frostDates = makeFrostDates('05-01');
    const now = new Date(2024, 2, 1); // well before that window
    const guidance = plantingGuidanceFor('carrots', frostDates, now);
    expect(guidance.headline).toBe('Plant Carrots around April 17');
    expect(guidance.detail).toContain('Direct sow only');
    expect(guidance.isPastDue).toBe(false);
  });

  it('flags isPastDue once today is on or after the recommended planting date', () => {
    const frostDates = makeFrostDates('05-01');
    const wellAfter = new Date(2024, 5, 1); // June — long after tomatoes' May 8 target
    const guidance = plantingGuidanceFor('tomatoes', frostDates, wellAfter);
    expect(guidance.isPastDue).toBe(true);
  });

  it('is not past due while the planting date is still ahead, even just a few days out', () => {
    // Tomatoes target May 8; May 3 is close but not there yet — Home should
    // not treat this as today's business until the day itself arrives.
    const frostDates = makeFrostDates('05-01');
    const fiveDaysBefore = new Date(2024, 4, 3);
    const guidance = plantingGuidanceFor('tomatoes', frostDates, fiveDaysBefore);
    expect(guidance.isPastDue).toBe(false);
  });

  it('is past due exactly on the target date itself', () => {
    const frostDates = makeFrostDates('05-01');
    const targetDay = new Date(2024, 4, 8); // tomatoes' own May 8 target
    const guidance = plantingGuidanceFor('tomatoes', frostDates, targetDay);
    expect(guidance.isPastDue).toBe(true);
  });

  it('includes an indoor-start date for crops usually started indoors', () => {
    const frostDates = makeFrostDates('05-01');
    const now = new Date(2024, 0, 1);
    const guidance = plantingGuidanceFor('peppers', frostDates, now);
    expect(guidance.detail).toContain('Start seeds indoors around March 6');
    expect(guidance.detail).toContain('Move outside around May 15');
  });

  it('has no indoor-start mention for a direct-sow-only crop', () => {
    const frostDates = makeFrostDates('05-01');
    const now = new Date(2024, 0, 1);
    const guidance = plantingGuidanceFor('corn', frostDates, now);
    expect(guidance.detail).not.toContain('Move outside');
  });

  describe('fall / second-season windows', () => {
    it('hands guidance to the fall window once spring has closed and fall is nearer', () => {
      // Broccoli: fall outdoor target is 12 weeks before first frost.
      const frostDates = makeFrostDates('04-15', '11-15');
      const now = new Date(2024, 8, 3); // Sep 3 — matches the reported real-world case
      const guidance = plantingGuidanceFor('broccoli', frostDates, now);
      // Past due, so the headline says so directly rather than naming a
      // now-past date (which read as "you missed it").
      expect(guidance.headline).toBe('Plant Broccoli now');
      expect(guidance.isPastDue).toBe(true);
      expect(guidance.detail).toContain('sweeter than spring');
    });

    it('still prefers the spring window in spring, even when a fall window exists', () => {
      const frostDates = makeFrostDates('04-15', '11-15');
      const now = new Date(2024, 2, 1); // March — close to spring, nowhere near fall
      const guidance = plantingGuidanceFor('broccoli', frostDates, now);
      expect(guidance.detail).toContain('bolting');
      expect(guidance.detail).not.toContain('sweeter than spring');
    });

    it('shows an upcoming (not past-due) fall date shortly before the fall window opens', () => {
      // Beets: fall outdoor target is 8 weeks before first frost.
      const frostDates = makeFrostDates('04-15', '11-15');
      const fallTarget = new Date(2024, 8, 20); // ~Sep 20, 8 weeks before Nov 15
      const now = new Date(2024, 8, 3); // Sep 3 — a couple weeks ahead of the target
      const guidance = plantingGuidanceFor('beets', frostDates, now);
      expect(guidance.headline).toBe(`Plant Beets around ${fallTarget.toLocaleDateString(undefined, { month: 'long', day: 'numeric' })}`);
      expect(guidance.isPastDue).toBe(false);
    });

    it('treats garlic as fall-only: no spring guidance even with a last-frost estimate', () => {
      // No real first-frost measurement (null) — garlic still gets a fall
      // date via the generic fall-frost reference rather than no guidance
      // at all, since it has no spring window to fall back to.
      const frostDates = makeFrostDates('04-15', null);
      // 3 weeks after the Nov 15 generic reference is Dec 6, held to the Nov 25 latest.
      const capTarget = new Date(2024, 10, 25);
      const guidance = plantingGuidanceFor('garlic', frostDates, new Date(2024, 3, 1));
      expect(guidance.detail).toContain('Plant cloves directly in the ground');
      expect(guidance.headline).toContain(capTarget.toLocaleDateString(undefined, { month: 'long', day: 'numeric' }));
    });

    it('falls back to fully generic guidance only when there is no frost estimate at all', () => {
      const guidance = plantingGuidanceFor('garlic', null, new Date(2024, 3, 1));
      expect(guidance.headline).toBe('Not planted yet');
      expect(guidance.detail).toContain('Plant cloves directly in the ground');
      expect(guidance.isPastDue).toBe(false);
    });

    it('trusts a normal (non-anomalous) measured frost even when later than the generic reference', () => {
      // Dec 1 first frost is a perfectly ordinary late-season frost, not
      // the "anomalously mild climate" case the cap exists for — it should
      // never be overridden by the (earlier) Nov 15 generic reference.
      const frostDates = makeFrostDates('04-15', '12-01');
      const target = new Date(2024, 8, 15); // radishes: 11 weeks before Dec 1
      const guidance = plantingGuidanceFor('radishes', frostDates, new Date(2024, 7, 1));
      expect(guidance.headline).toBe(`Plant Radishes around ${target.toLocaleDateString(undefined, { month: 'long', day: 'numeric' })}`);
    });

    it('substitutes the generic reference when the measured frost is anomalously late (mild coastal climate)', () => {
      // Feb 14 — the real value confirmed against actual archive data for a
      // Sonoma County, CA location — is well beyond the original Sep-Dec
      // search range, so it's treated as unreliable for fall-planting
      // timing and the generic Nov 15 reference is used instead.
      // The window opens at the usual date (12 weeks before Nov 15) and,
      // with a mild winter, stays open until 12 weeks before the real Feb 14.
      const frostDates = makeFrostDates('03-05', '02-14');
      const guidance = plantingGuidanceFor('broccoli', frostDates, new Date(2024, 8, 3));
      expect(guidance.headline).toBe('Plant Broccoli now');
      expect(guidance.isPastDue).toBe(true);
      expect(guidance.detail).toContain('any time until about November 22');
    });

    it('says to plant Brussels sprouts now in early November in a mild-winter place, not to start seeds in January', () => {
      const frostDates = makeFrostDates('03-05', '02-14');
      const now = new Date(2026, 10, 9);
      const guidance = plantingGuidanceFor('brusselssprouts', frostDates, now);
      expect(guidance.headline).toBe('Plant Brussels sprouts now');
      expect(guidance.detail).not.toContain('January');
      // Too late to start from seed this fall, so no seed plan (and not next spring's).
      expect(seedStartPlan('brusselssprouts', frostDates, now)).toBeNull();
    });

    it('leaves a cold location on its usual fall dates', () => {
      const frostDates = makeFrostDates('04-25', '10-15');
      const guidance = plantingGuidanceFor('brusselssprouts', frostDates, new Date(2026, 5, 20));
      const target = new Date(2026, 6, 23); // 12 weeks before Oct 15
      expect(guidance.headline).toBe(`Plant Brussels sprouts around ${target.toLocaleDateString(undefined, { month: 'long', day: 'numeric' })}`);
      expect(guidance.detail).not.toContain('mild winters');
    });

    it('reads as plantable now for fast crops too, under the same anomalous-frost real-world case', () => {
      // Same real Sonoma County, CA data as above — radishes and arugula
      // (explicitly reported as plantable "now" on Sep 3, not "January")
      // both correctly resolve to a near-immediate date via the generic
      // reference rather than backward-counting from the unreliable Feb 14.
      const frostDates = makeFrostDates('03-05', '02-14');
      const now = new Date(2024, 8, 3); // Sep 3
      const radishes = plantingGuidanceFor('radishes', frostDates, now);
      const arugula = plantingGuidanceFor('arugula', frostDates, now);
      expect(radishes.headline).not.toContain('January');
      expect(radishes.isPastDue).toBe(true);
      expect(arugula.headline).not.toContain('January');
      expect(arugula.isPastDue).toBe(true);
    });

    it('times garlic 3 weeks after a cold place\'s first frost', () => {
      const frostDates = makeFrostDates('05-10', '10-08');
      const guidance = plantingGuidanceFor('garlic', frostDates, new Date(2024, 8, 1));
      expect(guidance.headline).toBe('Plant Garlic around October 29');
    });

    it('never puts garlic later than late November, even after a December first frost', () => {
      const guidance = plantingGuidanceFor('garlic', makeFrostDates('02-25', '12-11'), new Date(2024, 8, 1));
      expect(guidance.headline).toBe('Plant Garlic around November 25');
    });

    it('gives garlic a real fall target date once a first-frost estimate exists', () => {
      const frostDates = makeFrostDates('04-15', '11-15');
      const target = new Date(2024, 10, 25); // 3 weeks after Nov 15 is Dec 6, held to Nov 25
      const guidance = plantingGuidanceFor('garlic', frostDates, new Date(2024, 9, 1));
      expect(guidance.headline).toBe(`Plant Garlic around ${target.toLocaleDateString(undefined, { month: 'long', day: 'numeric' })}`);
      expect(guidance.isPastDue).toBe(false);
    });

    it('does not offer fall guidance for a frost-tender, spring-only crop', () => {
      const frostDates = makeFrostDates('04-15', '11-15');
      const now = new Date(2024, 8, 3); // September — deep into what would be tomatoes' fall window if it had one
      const guidance = plantingGuidanceFor('tomatoes', frostDates, now);
      // No fall window, and this spring's date is long gone: it points to
      // next spring rather than saying "plant now" in September.
      const next = new Date(2025, 3, 22); // 1 week after Apr 15
      expect(guidance.headline).toBe(`Plant Tomatoes around ${next.toLocaleDateString(undefined, { month: 'long', day: 'numeric' })}`);
      expect(guidance.isPastDue).toBe(false);
    });

    it('never says to plant a crop "now" months after its window closed', () => {
      // Chicago-like: fall broccoli went in back in July; in November the
      // next chance is spring.
      const frostDates = makeFrostDates('04-25', '10-15');
      const nov = new Date(2026, 10, 9);
      for (const crop of ['broccoli', 'lettuce', 'peas', 'sweetpotatoes', 'tomatoes'] as const) {
        expect(plantingGuidanceFor(crop, frostDates, nov).isPastDue).toBe(false);
      }
      // Still "now" when it's only a little late.
      expect(plantingGuidanceFor('broccoli', frostDates, new Date(2026, 7, 5)).headline).toBe('Plant Broccoli now');
    });
  });

  describe('new crops added for the vegetable/fruit/flower expansion', () => {
    const NEW_CROPS = [
      'blackberries',
      'grapes',
      'rhubarb',
      'figs',
      'marigold',
      'zinnia',
      'sunflower',
      'cosmos',
      'nasturtium',
      'pansy',
    ] as const;

    it('produces valid, non-throwing guidance for every new crop with no frost estimate', () => {
      for (const crop of NEW_CROPS) {
        const guidance = plantingGuidanceFor(crop, null);
        expect(guidance.headline).toBe('Not planted yet');
        expect(guidance.detail.length).toBeGreaterThan(0);
        expect(guidance.date).toBeNull();
      }
    });

    it('computes a real spring target date for sunflower', () => {
      const frostDates = makeFrostDates('05-01');
      const guidance = plantingGuidanceFor('sunflower', frostDates, new Date(2024, 2, 1));
      expect(guidance.headline).toBe('Plant Sunflower around May 8');
      expect(guidance.date).not.toBeNull();
    });

    it('gives pansy both a spring and a fall window', () => {
      const frostDates = makeFrostDates('04-15', '11-15');
      const spring = plantingGuidanceFor('pansy', frostDates, new Date(2024, 2, 1));
      expect(spring.detail).toContain('cool weather');
      const fall = plantingGuidanceFor('pansy', frostDates, new Date(2024, 8, 3));
      expect(fall.detail.toLowerCase()).toContain('fall');
    });

    it('treats perennial fruit like rhubarb as an establishment-year planting', () => {
      const frostDates = makeFrostDates('05-01');
      const guidance = plantingGuidanceFor('rhubarb', frostDates, new Date(2024, 2, 1));
      expect(guidance.detail).toContain('first year');
      expect(guidance.detail).toContain('toxic');
    });
  });
});

describe('planting advice stays short (TestFlight 2026-12-04, garlic)', () => {
  const PLACES = [
    makeFrostDates('02-24', '12-05'),
    { ...makeFrostDates('02-24', '12-05'), warmNightsMonthDay: '04-25' },
    makeFrostDates('04-25', '10-15'),
    { ...makeFrostDates('01-20', null), latitude: 27 },
  ];

  it('fits every crop, in every month, in a few short lines', () => {
    const long: string[] = [];
    for (const crop of Object.keys(CROP_META) as CropKey[]) {
      for (const place of PLACES) {
        for (let month = 0; month < 12; month++) {
          const { headline, detail } = plantingGuidanceFor(crop, place, new Date(2026, month, 10));
          if (detail.length > (headline.endsWith('now') ? 145 : 185)) long.push(`${detail.length} ${headline}: ${detail}`);
          if (/window opened|plant it now/i.test(detail)) long.push(detail);
        }
      }
    }
    expect([...new Set(long)]).toEqual([]);
  });

  it('gives garlic the how and one tip under "Plant Garlic now"', () => {
    const g = plantingGuidanceFor('garlic', PLACES[0], new Date(2026, 11, 4));
    expect(g.headline).toBe('Plant Garlic now');
    expect(g.detail).toBe('Plant cloves directly in the ground. Cover with a thick layer of mulch, and harvest next summer.');
  });
});

describe('mild, foggy climates (TestFlight 2026-11-20, Santa Rosa)', () => {
  // Last frost Feb 24, first frost Dec 5, nights reach 48°F around Apr 25.
  const santaRosa: FrostEstimate = { ...makeFrostDates('02-24', '12-05'), warmNightsMonthDay: '04-25' };
  const nov = new Date(2026, 10, 20);

  it('waits for warm nights before tomatoes go out, and starts seeds from there', () => {
    const plan = seedStartPlan('tomatoes', santaRosa, nov)!;
    expect(plan.transplant.getTime()).toBeGreaterThanOrEqual(new Date(2027, 3, 25).getTime());
    // Six weeks before frost would have been mid-January; now it's March.
    expect(plan.startIndoors.getMonth()).toBe(2);
  });

  it('leaves cool crops on frost timing', () => {
    const plan = seedStartPlan('broccoli', santaRosa, nov);
    if (plan && plan.season === 'spring') expect(plan.transplant.getMonth()).toBeLessThan(3);
  });

  it('drops the optional indoor head start when the season is long', () => {
    expect(seedStartPlan('lettuce', santaRosa, nov)).toBeNull();
    expect(seedStartPlan('kale', santaRosa, nov)).toBeNull();
    // A short season still gets it.
    expect(seedStartPlan('lettuce', makeFrostDates('05-10', '09-25'), new Date(2027, 1, 1))).not.toBeNull();
  });
});
