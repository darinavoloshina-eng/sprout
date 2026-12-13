// plantingGuide.ts
// "Not planted yet" (PlantedBucket 'w0') needs fundamentally different
// guidance than "planted N weeks ago" gets from plantStageContent.ts /
// alertsEngine.ts's STAGE_TABLE: not care instructions for an established
// plant, but when to actually put it in the ground and how (seed vs.
// seedling, direct sow vs. starting indoors in a container first). That's
// computed here from the user's real frost-date estimate (api/frost.ts)
// rather than static per-bucket copy, which is why it's its own module —
// plantStageContent.ts already imports PlantedBucket from alertsEngine.ts,
// so either of those importing this (or each other) would risk a cycle;
// this one only depends on scheduleEngine's CropKey and types.ts.
//
// Two planting windows, not one: cool-season crops (broccoli, beets,
// garlic, and most other things that aren't frost-tender) get a real fall
// planting timed off the estimated first fall frost, alongside the spring
// window timed off the last spring frost — garlic, in particular, is
// fall-ONLY in real gardening practice (spring-planted garlic barely
// bulbs), which this used to get backwards. Warm-season, frost-tender
// crops (tomatoes, peppers, squash, melons, corn, and the rest) only get a
// spring window since a fall planting wouldn't mature before frost kills
// it. When both windows exist and a frost estimate is available for each,
// whichever window's target date is chronologically nearest to today wins
// — that's what lets fall guidance take over from spring guidance once
// spring's window has closed, instead of a crop staying stuck on stale
// spring advice (or "plant it now!") for the rest of the year.

import { CropKey } from './scheduleEngine';
import { FrostEstimate } from '../types';
import { cropLabel } from '../cropMeta';
import { SEASON_SHAPE } from '../plantStageContent';

export interface PlantingGuidance {
  headline: string;
  detail: string;
  /** True once today is on or past the recommended planting date. Home's
   * "what needs doing today" cards (see HomeScreen.tsx) gate on this
   * directly — Home only surfaces a not-planted-yet crop once it's
   * actually due, not ahead of time, so a crop that isn't plantable for
   * months doesn't get featured as if it were today's business. False
   * when there's no frost estimate, since timing can't be confirmed. */
  isPastDue: boolean;
  /** The actual calculated target date behind the headline, or null for the
   * fully generic (no-frost-estimate) fallback where no real date exists.
   * Lets a caller that browses by date (Calendar) place this guidance on
   * the specific day it lands on, rather than only surfacing it once due
   * (which is all isPastDue alone supports). */
  date: Date | null;
}

interface SeasonWindow {
  method: string;
  /** Weeks relative to that season's frost date: negative = before it,
   * positive = after it. */
  outdoorWeeksFromFrost: number;
  indoorWeeksFromFrost?: number;
  note: string;
}

interface PlantingMethodInfo {
  /** Timed off the estimated last spring frost. Omitted for fall-only
   * crops (garlic). */
  spring?: SeasonWindow;
  /** Timed off the estimated first fall frost, for a second/fall garden.
   * Omitted for frost-tender, single-season crops. */
  fall?: SeasonWindow;
}

const PLANTING_METHOD: Record<CropKey, PlantingMethodInfo> = {
  tomatoes: {
    spring: {
      method: 'Start seeds indoors',
      outdoorWeeksFromFrost: 1,
      indoorWeeksFromFrost: -6,
      note: 'Wait for nights that stay above 50°F.',
    },
  },
  cucumbers: {
    spring: {
      method: 'Direct sow, or start indoors for a head start',
      outdoorWeeksFromFrost: 1,
      indoorWeeksFromFrost: -3,
      note: 'Wait for warm soil. Cold soil stalls the seeds.',
    },
  },
  lettuce: {
    spring: {
      method: 'Direct sow, or start indoors for a head start',
      outdoorWeeksFromFrost: -2,
      indoorWeeksFromFrost: -6,
      note: 'A light frost is fine.',
    },
    fall: {
      method: 'Direct sow, or start seedlings in containers',
      outdoorWeeksFromFrost: -7,
      note: 'A light frost is fine, and cool weather keeps it from bolting.',
    },
  },
  carrots: {
    spring: {
      method: 'Direct sow only',
      outdoorWeeksFromFrost: -2,
      note: "Sow them where they'll grow. Carrots don't like being moved.",
    },
    fall: {
      method: 'Direct sow only',
      outdoorWeeksFromFrost: -10,
      note: 'Cold weather makes them sweeter.',
    },
  },
  peppers: {
    spring: {
      method: 'Start seeds indoors',
      outdoorWeeksFromFrost: 2,
      indoorWeeksFromFrost: -8,
      note: 'They like warmer soil than tomatoes.',
    },
  },
  basil: {
    spring: {
      method: 'Start indoors, or direct sow once it warms up',
      outdoorWeeksFromFrost: 1,
      indoorWeeksFromFrost: -6,
      note: 'Keep it away from any frost.',
    },
  },
  potatoes: {
    spring: {
      method: 'Plant seed potato pieces (with eyes) directly in the ground',
      outdoorWeeksFromFrost: -3,
      note: 'A light frost is fine.',
    },
  },
  garlic: {
    fall: {
      method: 'Plant cloves directly in the ground',
      outdoorWeeksFromFrost: 3,
      note: 'Cover with a thick layer of mulch, and harvest next summer.',
    },
  },
  strawberries: {
    spring: {
      method: 'Plant bare-root crowns or starts directly in the ground',
      outdoorWeeksFromFrost: -3,
      note: "You'll get berries the first year.",
    },
  },
  squash: {
    spring: {
      method: 'Direct sow, or start indoors for a head start',
      outdoorWeeksFromFrost: 1,
      indoorWeeksFromFrost: -3,
      note: 'Wait for warm soil.',
    },
  },
  corn: {
    spring: {
      method: 'Direct sow only',
      outdoorWeeksFromFrost: 1,
      note: 'Plant in a block, not one long row, so the ears fill out.',
    },
  },
  onions: {
    spring: {
      method: 'Start seeds indoors, or plant sets or seedlings',
      outdoorWeeksFromFrost: -3,
      indoorWeeksFromFrost: -11,
      note: 'Earlier is better.',
    },
  },
  broccoli: {
    spring: {
      method: 'Start seeds indoors, or buy seedlings',
      outdoorWeeksFromFrost: -1,
      indoorWeeksFromFrost: -6,
      note: 'A light frost is fine. Early planting keeps it from bolting in summer heat.',
    },
    fall: {
      method: 'Start seeds indoors, or buy seedlings',
      outdoorWeeksFromFrost: -12,
      indoorWeeksFromFrost: -18,
      note: 'Fall broccoli is often sweeter than spring. Cover the heads in a hard frost.',
    },
  },
  cauliflower: {
    spring: {
      method: 'Start seeds indoors, or buy seedlings',
      outdoorWeeksFromFrost: -1,
      indoorWeeksFromFrost: -6,
      note: 'Steady water and mild weather give you full heads.',
    },
    fall: {
      method: 'Start seeds indoors, or buy seedlings',
      outdoorWeeksFromFrost: -13,
      indoorWeeksFromFrost: -19,
      note: 'Keep young plants well watered if it is still hot out.',
    },
  },
  cabbage: {
    spring: {
      method: 'Start seeds indoors, or buy seedlings',
      outdoorWeeksFromFrost: -1,
      indoorWeeksFromFrost: -6,
      note: 'A light frost is fine. Early planting beats the summer heat.',
    },
    fall: {
      method: 'Start seeds indoors, or buy seedlings',
      outdoorWeeksFromFrost: -11,
      indoorWeeksFromFrost: -17,
      note: 'Cool weather makes firmer, sweeter heads.',
    },
  },
  kale: {
    spring: {
      method: 'Direct sow, or start indoors for a head start',
      outdoorWeeksFromFrost: -2,
      indoorWeeksFromFrost: -7,
      note: 'Very cold-hardy, so it can go in early.',
    },
    fall: {
      method: 'Direct sow, or start seedlings',
      outdoorWeeksFromFrost: -9,
      note: 'A light frost makes it taste better.',
    },
  },
  spinach: {
    spring: {
      method: 'Direct sow',
      outdoorWeeksFromFrost: -3,
      note: 'Get it in early. It bolts fast in heat.',
    },
    fall: {
      method: 'Direct sow',
      outdoorWeeksFromFrost: -6,
      note: 'It shrugs off frost, so you can keep picking into the cold.',
    },
  },
  chard: {
    spring: {
      method: 'Direct sow, or start indoors for a head start',
      outdoorWeeksFromFrost: -1,
      indoorWeeksFromFrost: -5,
      note: 'It keeps giving you leaves all season.',
    },
    fall: {
      method: 'Direct sow, or start seedlings',
      outdoorWeeksFromFrost: -8,
      note: 'A light frost is fine.',
    },
  },
  beets: {
    spring: {
      method: 'Direct sow only',
      outdoorWeeksFromFrost: -2,
      note: 'Soak the seeds overnight first so they sprout faster.',
    },
    fall: {
      method: 'Direct sow only',
      outdoorWeeksFromFrost: -8,
      note: 'Cool weather makes them sweeter.',
    },
  },
  radishes: {
    spring: {
      method: 'Direct sow only',
      outdoorWeeksFromFrost: -3,
      note: 'Ready in weeks. Sow a few more every couple of weeks.',
    },
    fall: {
      method: 'Direct sow only',
      outdoorWeeksFromFrost: -11,
      note: 'Ready in about a month. Sow a few more every couple of weeks.',
    },
  },
  turnips: {
    spring: {
      method: 'Direct sow only',
      outdoorWeeksFromFrost: -3,
      note: 'A light frost is fine. Thin them so the roots have room.',
    },
    fall: {
      method: 'Direct sow only',
      outdoorWeeksFromFrost: -6,
      note: 'A light frost makes them sweeter.',
    },
  },
  rutabaga: {
    spring: {
      method: 'Direct sow only',
      outdoorWeeksFromFrost: -1,
      note: 'Slower than turnips, so give them time.',
    },
    fall: {
      method: 'Direct sow only',
      outdoorWeeksFromFrost: -12,
      note: 'Slower than turnips. Cold makes them sweeter.',
    },
  },
  kohlrabi: {
    spring: {
      method: 'Direct sow, or start indoors for a head start',
      outdoorWeeksFromFrost: -2,
      indoorWeeksFromFrost: -7,
      note: 'Pick them small. Big ones turn woody.',
    },
    fall: {
      method: 'Direct sow, or start seedlings',
      outdoorWeeksFromFrost: -8,
      note: 'A light frost is fine, and cool weather keeps them mild.',
    },
  },
  peas: {
    spring: {
      method: 'Direct sow only',
      outdoorWeeksFromFrost: -3,
      note: 'Get them in early. They like the cold, not the heat.',
    },
    fall: {
      method: 'Direct sow only',
      outdoorWeeksFromFrost: -9,
      note: 'Keep them watered if it is still hot out. The pods like cool weather.',
    },
  },
  beans: {
    spring: {
      method: 'Direct sow only',
      outdoorWeeksFromFrost: 1,
      note: 'Wait for warm soil. The seeds rot in cold, wet ground.',
    },
  },
  zucchini: {
    spring: {
      method: 'Direct sow, or start indoors for a head start',
      outdoorWeeksFromFrost: 1,
      indoorWeeksFromFrost: -3,
      note: 'Once it starts, check it every day. It grows fast.',
    },
  },
  pumpkin: {
    spring: {
      method: 'Direct sow',
      outdoorWeeksFromFrost: 1,
      note: 'Give it plenty of room to sprawl.',
    },
  },
  eggplant: {
    spring: {
      method: 'Start seeds indoors',
      outdoorWeeksFromFrost: 2,
      indoorWeeksFromFrost: -8,
      note: 'It needs warm soil, like peppers.',
    },
  },
  celery: {
    spring: {
      method: 'Start seeds indoors',
      outdoorWeeksFromFrost: 1,
      indoorWeeksFromFrost: -9,
      note: "Wait for milder nights, and don't let it dry out.",
    },
  },
  asparagus: {
    spring: {
      method: 'Plant crowns directly in the ground',
      outdoorWeeksFromFrost: -1,
      note: 'It comes back every year. The first real harvest is in year three.',
    },
  },
  brusselssprouts: {
    spring: {
      method: 'Start seeds indoors, or buy seedlings',
      outdoorWeeksFromFrost: 0,
      indoorWeeksFromFrost: -6,
      note: 'A long grower. Fall frost makes the sprouts sweeter.',
    },
    // The way most gardeners grow it: planted in late summer or fall, it
    // matures in cool weather and frost sweetens the sprouts. Spring
    // plantings often size up in summer heat and turn loose and bitter.
    fall: {
      method: 'Plant seedlings, or start seeds indoors',
      outdoorWeeksFromFrost: -12,
      indoorWeeksFromFrost: -18,
      note: 'A few light frosts make them sweeter. Pick from the bottom up.',
    },
  },
  leeks: {
    spring: {
      method: 'Start seeds indoors, or buy seedlings',
      outdoorWeeksFromFrost: -2,
      indoorWeeksFromFrost: -10,
      note: 'Hill soil around the stems as they grow to keep them white.',
    },
    fall: {
      method: 'Plant seedlings',
      outdoorWeeksFromFrost: -16,
      note: 'They hold in the ground into winter, so pull them as you need them.',
    },
  },
  okra: {
    spring: {
      method: 'Direct sow',
      outdoorWeeksFromFrost: 2,
      note: 'It loves heat, so wait for warm soil.',
    },
  },
  sweetpotatoes: {
    spring: {
      method: 'Plant slips (rooted cuttings), not seed',
      outdoorWeeksFromFrost: 3,
      note: 'Wait until the soil is really warm.',
    },
  },
  watermelon: {
    spring: {
      method: 'Direct sow, or start indoors for a head start',
      outdoorWeeksFromFrost: 2,
      indoorWeeksFromFrost: -2, // 4 weeks indoors: melons sulk if their roots outgrow the pot
      note: 'It needs warm soil and a long summer.',
    },
  },
  cantaloupe: {
    spring: {
      method: 'Direct sow, or start indoors for a head start',
      outdoorWeeksFromFrost: 2,
      indoorWeeksFromFrost: -2, // 4 weeks indoors: melons sulk if their roots outgrow the pot
      note: 'It needs warm soil and plenty of sun.',
    },
  },
  arugula: {
    spring: {
      method: 'Direct sow',
      outdoorWeeksFromFrost: -2,
      note: 'Sow a little more every couple of weeks.',
    },
    fall: {
      method: 'Direct sow',
      outdoorWeeksFromFrost: -11,
      note: 'Sow a little more every couple of weeks. It lasts longer in cool weather.',
    },
  },
  collards: {
    spring: {
      method: 'Direct sow, or start indoors for a head start',
      outdoorWeeksFromFrost: -2,
      indoorWeeksFromFrost: -7,
      note: 'An easy one. It handles cold and heat.',
    },
    fall: {
      method: 'Direct sow, or start seedlings',
      outdoorWeeksFromFrost: -9,
      note: 'A light frost makes them sweeter.',
    },
  },
  bokchoy: {
    spring: {
      method: 'Direct sow, or start indoors for a head start',
      outdoorWeeksFromFrost: -2,
      indoorWeeksFromFrost: -6,
      note: 'Get it in early. It bolts once the heat arrives.',
    },
    fall: {
      method: 'Direct sow, or start seedlings',
      outdoorWeeksFromFrost: -7,
      note: 'Cool weather keeps it from bolting.',
    },
  },
  cilantro: {
    spring: {
      method: 'Direct sow',
      outdoorWeeksFromFrost: -1,
      note: 'Sow a little every few weeks. It bolts fast in heat.',
    },
    fall: {
      method: 'Direct sow',
      outdoorWeeksFromFrost: -7,
      note: 'Easier than spring. Cool weather makes it last longer.',
    },
  },
  dill: {
    spring: {
      method: 'Direct sow',
      outdoorWeeksFromFrost: -1,
      note: 'Sow a little every few weeks. It bolts in heat.',
    },
    fall: {
      method: 'Direct sow',
      outdoorWeeksFromFrost: -6,
      note: 'Cool weather makes it last longer.',
    },
  },
  parsley: {
    spring: {
      method: 'Direct sow, or start indoors for a head start',
      outdoorWeeksFromFrost: -2,
      indoorWeeksFromFrost: -10,
      note: 'Be patient. It can take a few weeks to sprout.',
    },
    fall: {
      method: 'Direct sow, or start seedlings',
      outdoorWeeksFromFrost: -10,
      note: 'Slow to start, but it often lasts through a mild winter.',
    },
  },
  chives: {
    spring: {
      method: 'Direct sow, or start indoors for a head start',
      outdoorWeeksFromFrost: -2,
      indoorWeeksFromFrost: -8,
      note: 'Easygoing, and it comes back every year.',
    },
  },
  mint: {
    spring: {
      method: 'Start from a nursery start, not seed',
      outdoorWeeksFromFrost: -1,
      note: 'Keep it in a pot. It spreads everywhere.',
    },
  },
  rosemary: {
    spring: {
      method: 'Start from a nursery start; seed is slow and unreliable',
      outdoorWeeksFromFrost: 0,
      note: 'Go easy on the water. It dislikes wet roots.',
    },
  },
  thyme: {
    spring: {
      method: 'Start from a nursery start; seed is slow and unreliable',
      outdoorWeeksFromFrost: 0,
      note: 'Go easy on the water.',
    },
  },
  oregano: {
    spring: {
      method: 'Start from a nursery start; seed is slow and unreliable',
      outdoorWeeksFromFrost: 0,
      note: 'Go easy on the water. Drier plants have more flavor.',
    },
  },
  sage: {
    spring: {
      method: 'Start from a nursery start; seed is slow and unreliable',
      outdoorWeeksFromFrost: 0,
      note: 'Go easy on the water, and plant it where the soil drains well.',
    },
  },
  blueberries: {
    spring: {
      method: 'Plant a potted bush, not seed',
      outdoorWeeksFromFrost: -1,
      note: 'It needs acidic soil. Expect a light harvest the first year.',
    },
  },
  raspberries: {
    spring: {
      method: 'Plant bare-root canes',
      outdoorWeeksFromFrost: -2,
      note: 'The first year is for settling in. More berries come next year.',
    },
  },
  blackberries: {
    spring: {
      method: 'Plant bare-root canes',
      outdoorWeeksFromFrost: -2,
      note: 'The first year is for settling in. More berries come next year.',
    },
  },
  grapes: {
    spring: {
      method: 'Plant a bare-root or potted vine',
      outdoorWeeksFromFrost: -1,
      note: 'Give it something to climb. Expect little or no fruit the first year.',
    },
  },
  rhubarb: {
    spring: {
      method: 'Plant crowns directly in the ground',
      outdoorWeeksFromFrost: -2,
      note: "Don't pick any stalks the first year. Never eat the leaves: they're toxic.",
    },
  },
  figs: {
    spring: {
      method: 'Plant a potted or bare-root tree',
      outdoorWeeksFromFrost: 0,
      note: 'Where winters are cold, grow it in a big pot you can move to shelter.',
    },
  },
  lemon: {
    spring: {
      method: 'Plant a potted tree',
      outdoorWeeksFromFrost: 1,
      note: 'Frost hurts it. Where winters are cold, grow it in a pot you can bring inside.',
    },
  },
  lime: {
    spring: {
      method: 'Plant a potted tree',
      outdoorWeeksFromFrost: 1,
      note: 'Even more tender than lemon. Where winters are cold, grow it in a pot you can bring inside.',
    },
  },
  orange: {
    spring: {
      method: 'Plant a potted tree',
      outdoorWeeksFromFrost: 1,
      note: 'Frost hurts it. Where winters are cold, grow it in a pot you can bring inside.',
    },
  },
  kumquat: {
    spring: {
      method: 'Plant a potted tree',
      outdoorWeeksFromFrost: 0,
      note: 'The hardiest citrus. Give it shelter where winters are cold.',
    },
  },
  olive: {
    spring: {
      method: 'Plant a potted or bare-root tree',
      outdoorWeeksFromFrost: 0,
      note: 'Shelter a young tree where winters are cold.',
    },
  },
  avocado: {
    spring: {
      method: 'Plant a potted tree',
      outdoorWeeksFromFrost: 2,
      note: 'Frost hurts it, especially while young. Fruit takes several years.',
    },
  },
  pomegranate: {
    spring: {
      method: 'Plant a potted or bare-root tree',
      outdoorWeeksFromFrost: -1,
      note: 'Where winters freeze hard, grow it in a pot you can shelter.',
    },
  },
  peach: {
    spring: {
      method: 'Plant a bare-root or potted tree while still dormant',
      outdoorWeeksFromFrost: -2,
      note: 'Pick a sunny spot that drains well. One tree is usually enough for fruit.',
    },
  },
  cherry: {
    spring: {
      method: 'Plant a bare-root or potted tree while still dormant',
      outdoorWeeksFromFrost: -2,
      note: "Sweet cherries often need a second tree nearby to fruit. Sour ones usually don't.",
    },
  },
  apple: {
    spring: {
      method: 'Plant a bare-root or potted tree while still dormant',
      outdoorWeeksFromFrost: -2,
      note: 'Most apples need a second variety nearby to fruit. Check the tag.',
    },
  },
  pear: {
    spring: {
      method: 'Plant a bare-root or potted tree while still dormant',
      outdoorWeeksFromFrost: -2,
      note: 'Most pears need a second variety nearby to fruit. Check the tag.',
    },
  },
  plum: {
    spring: {
      method: 'Plant a bare-root or potted tree while still dormant',
      outdoorWeeksFromFrost: -2,
      note: "Japanese plums usually need a second variety nearby to fruit. European ones usually don't.",
    },
  },
  greenonions: {
    spring: {
      method: 'Direct sow, or plant sets',
      outdoorWeeksFromFrost: -4,
      note: 'They can take the cold, and they grow well in a pot.',
    },
    fall: {
      method: 'Direct sow, or plant sets',
      outdoorWeeksFromFrost: -8,
      note: "You'll be picking well into the cold months.",
    },
  },
  tomatillos: {
    spring: {
      method: 'Start seeds indoors, or buy seedlings',
      outdoorWeeksFromFrost: 1,
      indoorWeeksFromFrost: -6,
      note: 'Plant at least two. One on its own rarely sets fruit.',
    },
  },
  marigold: {
    spring: {
      method: 'Direct sow, or start indoors for a head start',
      outdoorWeeksFromFrost: 1,
      indoorWeeksFromFrost: -6,
      note: 'It loves heat, and it looks good next to vegetables.',
    },
  },
  zinnia: {
    spring: {
      method: 'Direct sow, or start indoors for a head start',
      outdoorWeeksFromFrost: 1,
      indoorWeeksFromFrost: -4,
      note: 'One of the easiest cut flowers to grow from seed.',
    },
  },
  sunflower: {
    spring: {
      method: 'Direct sow only',
      outdoorWeeksFromFrost: 1,
      note: "Sow it where it will grow. It doesn't like being moved.",
    },
  },
  cosmos: {
    spring: {
      method: 'Direct sow, or start indoors for a head start',
      outdoorWeeksFromFrost: 1,
      indoorWeeksFromFrost: -5,
      note: 'Skip the fertilizer. Rich soil gives you leaves, not flowers.',
    },
  },
  nasturtium: {
    spring: {
      method: 'Direct sow only',
      outdoorWeeksFromFrost: 1,
      note: 'Sow it where it will grow. You can eat the leaves and flowers.',
    },
  },
  pansy: {
    spring: {
      method: 'Direct sow, or start indoors for a head start',
      outdoorWeeksFromFrost: -3,
      indoorWeeksFromFrost: -12,
      note: 'It likes cool weather and fades in summer heat.',
    },
    fall: {
      method: 'Direct sow, or start seedlings',
      outdoorWeeksFromFrost: -6,
      note: 'In mild places, fall pansies often bloom all winter.',
    },
  },
  dahlias: {
    spring: {
      method: 'Plant tubers directly in the ground',
      outdoorWeeksFromFrost: 2,
      note: 'Wait for warm soil. Tubers rot in cold, wet ground.',
    },
  },
  other: {
    spring: {
      method: 'Check the seed packet or plant tag',
      outdoorWeeksFromFrost: 0,
      note: 'Around your last frost is a good default.',
    },
  },
};

export function parseMonthDay(monthDay: string, year: number): Date {
  const [m, d] = monthDay.split('-').map(Number);
  return new Date(year, m - 1, d);
}

/** Calendar weeks, not raw milliseconds: across a daylight-saving change a
 * fixed 7×24h step lands an hour off — at 11pm the day before — which
 * showed up as planting dates a day early. */
export function addWeeks(date: Date, weeks: number): Date {
  const d = new Date(date);
  d.setDate(d.getDate() + weeks * 7);
  return d;
}

function formatDate(date: Date): string {
  return date.toLocaleDateString(undefined, { month: 'long', day: 'numeric' });
}

interface Candidate {
  season: 'spring' | 'fall';
  window: SeasonWindow;
  frostDate: Date;
  outdoorDate: Date;
  /** Mild-winter fall windows only: the last good day to plant, timed from
   * the real (late) first frost, while outdoorDate stays the usual opening
   * date. Between the two it's "plant now". */
  until?: Date;
  /** The real first frost `until` is timed from. */
  untilFrost?: Date;
  /** Spring windows of crops with no fall window (tomatoes, squash...):
   * the last date that still leaves the season it needs before fall. */
  lateUntil?: Date;
}

// How late a planting date can be and still be worth doing ("plant now").
// Past that, the window is over and the next one is what to plan for.
const LATE_PLANTING_GRACE_WEEKS = 4;

/** Ordering key for a candidate: a window open today (from its date to a
 * few weeks after, or its mild-winter deadline) comes first; then upcoming
 * windows, soonest first; windows that are over come last. This used to be
 * plain "nearest date, past or future", which told someone in Chicago to
 * plant broccoli "now" in November because its August date was nearer than
 * next spring's. */
function windowRank(c: Candidate, now: Date): number {
  const start = c.outdoorDate.getTime();
  const graceEnd = addWeeks(c.until ?? c.outdoorDate, LATE_PLANTING_GRACE_WEEKS).getTime();
  const end = Math.max(graceEnd, c.lateUntil?.getTime() ?? 0);
  const t = now.getTime();
  if (t >= start && t <= end) return 0;
  if (t < start) return 1 + (start - t);
  return Number.MAX_SAFE_INTEGER / 2 + (t - end);
}

// A generic, typical first fall frost, substituted in only when the real
// measured estimate is anomalously late (see isAnomalouslyLateFrost below).
// Mild, coastal-influenced climates can have a real first frost as late as
// January or February (see frost.ts) — backward-computing a fall planting
// date from that pushes even fast, forgiving crops toward literal
// midwinter, which no real gardening guide would recommend, because the
// fall-planting window is really set by when summer heat breaks and days
// start shortening, not by the literal frost date.
const FALL_FROST_CAP: Record<'north' | 'south', string> = { north: '11-15', south: '05-15' };

// How far frost.ts's fall search originally ran (Sep1-Dec31 north /
// Feb1-May31 south, ~121 days) before it was widened to catch mild-climate
// first frosts landing in Jan/Feb (or Jun/Jul south) — see frost.ts's own
// comment. A measured first frost beyond that original span is exactly the
// case the widening was for: a real value, but too late to usefully time a
// fall garden by, so FALL_FROST_CAP substitutes for it instead. A frost
// within the original span (the normal case for most temperate climates)
// is always trusted as-is, however late in that range it falls.
const ORIGINAL_FALL_SEARCH_DAYS = 121;

function daysFromFallAnchor(monthDay: string, isNorthern: boolean): number {
  const anchorMonth = isNorthern ? 8 : 1; // Sep (north) / Feb (south), 0-indexed
  const refYear = 2021; // arbitrary non-leap reference year
  const anchor = new Date(refYear, anchorMonth, 1);
  const [m, d] = monthDay.split('-').map(Number);
  let target = new Date(refYear, m - 1, d);
  if (target < anchor) target = new Date(refYear + 1, m - 1, d); // wrapped into the window's following year
  return Math.round((target.getTime() - anchor.getTime()) / 86400000);
}

function isAnomalouslyLateFrost(monthDay: string, isNorthern: boolean): boolean {
  return daysFromFallAnchor(monthDay, isNorthern) > ORIGINAL_FALL_SEARCH_DAYS;
}

/** The first-frost month-day to actually trust for "weeks until frost"
 * timing — the real measured estimate, unless it's anomalously late (see
 * isAnomalouslyLateFrost above), in which case the generic FALL_FROST_CAP
 * reference substitutes for it. Exported so anything else that needs a
 * reliable frost reference — taskEngine.ts's succession-planting season
 * bound, for one — uses the exact same rule this file already applies to
 * fall planting windows, rather than a second, possibly-diverging one. */
export function effectiveFirstFrostMonthDay(frostDates: FrostEstimate | null | undefined): string | null {
  return cappedFirstFrost(frostDates);
}

/** For cool-season crops planted in fall (broccoli, kale, lettuce, peas,
 * Brussels sprouts...): the real measured first frost, however late.
 * These crops grow through cool weather, so in a mild-winter place whose
 * first frost isn't until January or February (much of coastal and
 * northern California), fall planting really does run into November and
 * December. The generic Nov 15 cap is right for things limited by warmth
 * (a tomato's season end) but timed these crops two to three months early:
 * Brussels sprouts said "start in January" in early November, when it was
 * the best time to plant them. */
export function coolSeasonFirstFrostMonthDay(frostDates: FrostEstimate | null | undefined): string | null {
  if (!frostDates) return null;
  return frostDates.firstFrostMonthDay ?? cappedFirstFrost(frostDates);
}

// Fall plantings timed by winter cold rather than by how long cool weather
// lasts: garlic needs a cold spell to form cloves, so a mild-winter place
// still plants it in mid-to-late fall, not just before a February frost.
const FALL_TIMED_BY_COLD = new Set<CropKey>(['garlic']);
// ...but never later than this: three weeks after a December first frost
// (Austin, Raleigh) would mean planting garlic in the new year, when
// Southern guides say to have it in by late November.
const COLD_TIMED_LATEST = { north: '11-25', south: '05-25' } as const;

// Fall planting ends because winter days get too short, not because of
// frost: below about 10 hours of daylight, plants essentially stop growing
// (UC Master Gardeners of Sonoma County put that at Nov 17 to Jan 23
// there, and list nothing to plant outdoors in November or December). So
// a cool-season crop has to be well along before then, and the usual
// frost-timed fall window is right for most of the country, Sonoma and
// Sacramento included. Only where the shortest day stays at 10 hours or
// more (the Gulf Coast, south Texas, Florida) do lettuce, kale and the
// like keep growing all winter. There, and only with a long frost-free
// season, the cool-season fall window stays open until it would be for a
// first frost this many weeks later.
const MILD_WINTER_MIN_FROST_FREE_DAYS = 270;
const MILD_WINTER_EXTRA_WEEKS = 8;
const MIN_WINTER_DAYLIGHT_HOURS = 10;

/** Hours of daylight on the shortest day of the year at `latitude`
 * (standard sunrise/sunset, with refraction). */
export function shortestDayHours(latitude: number): number {
  const rad = Math.PI / 180;
  const phi = Math.abs(latitude) * rad;
  const decl = -23.44 * rad; // winter solstice, for whichever hemisphere
  const cosH = (Math.sin(-0.833 * rad) - Math.sin(phi) * Math.sin(decl)) / (Math.cos(phi) * Math.cos(decl));
  if (cosH <= -1) return 24;
  if (cosH >= 1) return 0;
  return (2 * Math.acos(cosH)) / rad / 15;
}

function hasMildWinters(frostDates: FrostEstimate | null | undefined): boolean {
  if (!frostDates || frostDates.latitude == null) return false;
  if (shortestDayHours(frostDates.latitude) < MIN_WINTER_DAYLIGHT_HOURS) return false;
  if (!frostDates.firstFrostMonthDay) return true;
  const year = 2021; // any non-leap year: only the gap between the dates matters
  const last = parseMonthDay(frostDates.lastFrostMonthDay, year);
  let first = parseMonthDay(frostDates.firstFrostMonthDay, year);
  if (first.getTime() <= last.getTime()) first = parseMonthDay(frostDates.firstFrostMonthDay, year + 1);
  return Math.round((first.getTime() - last.getTime()) / 86400000) >= MILD_WINTER_MIN_FROST_FREE_DAYS;
}

/** Days from the last spring frost to the next first frost. */
function frostFreeDays(frostDates: FrostEstimate): number {
  if (!frostDates.firstFrostMonthDay) return 365;
  const year = 2021;
  const last = parseMonthDay(frostDates.lastFrostMonthDay, year);
  let first = parseMonthDay(frostDates.firstFrostMonthDay, year);
  if (first.getTime() <= last.getTime()) first = parseMonthDay(frostDates.firstFrostMonthDay, year + 1);
  return Math.round((first.getTime() - last.getTime()) / 86400000);
}

/** A long frost-free season (8 months or more): the ground is workable
 * nearly all year, so crops that can be sown outside don't need an indoor
 * head start. TestFlight note 2026-11-20: Santa Rosa was told to start
 * lettuce and kale indoors in January. */
const NO_HEAD_START_MIN_FROST_FREE_DAYS = 240;

function needsNoHeadStart(frostDates: FrostEstimate | null | undefined): boolean {
  return !!frostDates && frostFreeDays(frostDates) >= NO_HEAD_START_MIN_FROST_FREE_DAYS;
}

function cappedFirstFrost(frostDates: FrostEstimate | null | undefined): string | null {
  if (!frostDates) return null;
  const isNorthern = frostDates.isNorthernHemisphere !== false;
  const cap = FALL_FROST_CAP[isNorthern ? 'north' : 'south'];
  const measured = frostDates.firstFrostMonthDay;
  return measured && !isAnomalouslyLateFrost(measured, isNorthern) ? measured : cap;
}

/** What to do about a crop the user hasn't planted yet: when (relative to
 * their real frost-date estimates) and how (seed vs. seedling, container vs.
 * direct in the ground, spring vs. fall). Falls back to generic, date-free
 * guidance when no frost estimate exists yet (no location set) or the crop
 * has no window matching the frost data that is available. */
/** Every dated planting window for `crop` around `now` — spring and fall,
 * last/this/next year — nearest to `now` first. Empty when there's no
 * frost estimate to time anything from. Shared by plantingGuidanceFor and
 * seedStartPlan so the two always agree on which season is current. */
/** Crops that truly want heat. "Goes out after the last frost" was the old
 * test, which called celery (planted out a week after frost because young
 * plants bolt in the cold, but a cool-weather crop) "loves warm weather".
 * TestFlight note 2026-11-20. */
// Cool-season crops that bolt after a run of cold nights, so they go out
// halfway between the last frost and warm nights (see candidatesFor).
const MILD_NIGHT_CROPS = new Set<string>(['celery']);

const WARM_SEASON_CROPS = new Set<string>([
  'tomatoes', 'cucumbers', 'peppers', 'basil', 'squash', 'corn', 'beans', 'zucchini', 'pumpkin',
  'eggplant', 'okra', 'sweetpotatoes', 'watermelon', 'cantaloupe', 'tomatillos',
]);

function candidatesFor(crop: CropKey, frostDates: FrostEstimate | null | undefined, now: Date): Candidate[] {
  const info = PLANTING_METHOD[crop];
  const candidates: Candidate[] = [];

  function addCandidates(season: 'spring' | 'fall', windowIn: SeasonWindow | undefined, frostMonthDay: string | null | undefined) {
    if (!windowIn || !frostMonthDay) return;
    // Optional indoor start ("Direct sow, or start indoors…") is dropped
    // where the season is long enough not to need the head start.
    const window: SeasonWindow =
      windowIn.indoorWeeksFromFrost != null && windowIn.method.startsWith('Direct sow') && needsNoHeadStart(frostDates)
        ? { ...windowIn, indoorWeeksFromFrost: undefined }
        : windowIn;
    // Three occurrences (last year's, this year's, next year's) of the
    // same frost anchor so the nearest-to-today pick below wraps correctly
    // around the calendar-year boundary in either direction.
    for (const yearOffset of [-1, 0, 1]) {
      let frostDate = parseMonthDay(frostMonthDay, now.getFullYear() + yearOffset);
      // Heat lovers wait for warm nights too, not just the last frost. The
      // anchor moves so the indoor start shifts along with the outdoor date.
      const warmMD = frostDates?.warmNightsMonthDay;
      if (season === 'spring' && warmMD && WARM_SEASON_CROPS.has(crop)) {
        const warm = parseMonthDay(warmMD, frostDate.getFullYear());
        const out = addWeeks(frostDate, window.outdoorWeeksFromFrost);
        if (warm.getTime() > out.getTime()) frostDate = addWeeks(warm, -window.outdoorWeeksFromFrost);
      }
      // Bolt-prone crops wait for milder nights: halfway from the last
      // frost to warm nights. Celery planted out a week after a February
      // frost in Santa Rosa sat through a month of 40°F nights, and its
      // indoor start landed on Dec 13 (TestFlight note 2026-12-03; local
      // guides say January).
      if (season === 'spring' && warmMD && MILD_NIGHT_CROPS.has(crop)) {
        const warm = parseMonthDay(warmMD, frostDate.getFullYear());
        const mild = new Date((frostDate.getTime() + warm.getTime()) / 2);
        const out = addWeeks(frostDate, window.outdoorWeeksFromFrost);
        if (mild.getTime() > out.getTime()) frostDate = addWeeks(mild, -window.outdoorWeeksFromFrost);
      }
      candidates.push({ season, window, frostDate, outdoorDate: addWeeks(frostDate, window.outdoorWeeksFromFrost) });
    }
  }

  addCandidates('spring', info.spring, frostDates?.lastFrostMonthDay);
  // A summer crop (no fall window) can still go in late, as long as there's
  // the season it needs left before fall: tomatoes in May in Sonoma, not
  // "next March".
  const weeksToHarvest = SEASON_SHAPE[crop]?.weeks;
  const fallRef = effectiveFirstFrostMonthDay(frostDates);
  if (!info.fall && weeksToHarvest && fallRef) {
    for (const c of candidates) {
      let fall = parseMonthDay(fallRef, c.frostDate.getFullYear());
      if (fall.getTime() < c.frostDate.getTime()) fall = parseMonthDay(fallRef, c.frostDate.getFullYear() + 1);
      const late = addWeeks(fall, -weeksToHarvest);
      if (late.getTime() > c.outdoorDate.getTime()) c.lateUntil = late;
    }
  }
  // Fall opens at the usual date (timed from a typical first frost). In a
  // mild-winter place whose real first frost is much later, a cool-season
  // crop can keep going in until a few weeks before that real frost.
  const capped = effectiveFirstFrostMonthDay(frostDates);
  addCandidates('fall', info.fall, capped);
  if (FALL_TIMED_BY_COLD.has(crop)) {
    const latestMD = COLD_TIMED_LATEST[frostDates?.isNorthernHemisphere === false ? 'south' : 'north'];
    for (const c of candidates) {
      if (c.season !== 'fall') continue;
      // The latest date in the same season as this frost (same year, or the
      // year before when the frost itself is already into the new year).
      let latest = parseMonthDay(latestMD, c.frostDate.getFullYear());
      if (latest.getTime() > addWeeks(c.frostDate, 26).getTime()) latest = parseMonthDay(latestMD, c.frostDate.getFullYear() - 1);
      if (c.outdoorDate.getTime() > latest.getTime()) c.outdoorDate = latest;
    }
  }
  const real = coolSeasonFirstFrostMonthDay(frostDates);
  const mild = hasMildWinters(frostDates);
  if (info.fall && real && capped && (real !== capped || mild) && !FALL_TIMED_BY_COLD.has(crop)) {
    for (const c of candidates) {
      if (c.season !== 'fall') continue;
      let realFrost = parseMonthDay(real, c.frostDate.getFullYear());
      if (realFrost.getTime() < c.frostDate.getTime()) realFrost = parseMonthDay(real, c.frostDate.getFullYear() + 1);
      // Mild winters: the first frost is a light one that hardy crops
      // shrug off, so planting keeps going well past it.
      if (mild) {
        const extended = addWeeks(c.frostDate, MILD_WINTER_EXTRA_WEEKS);
        if (extended.getTime() > realFrost.getTime()) realFrost = extended;
      }
      const until = addWeeks(realFrost, info.fall.outdoorWeeksFromFrost);
      if (until.getTime() > c.outdoorDate.getTime()) {
        c.until = until;
        c.untilFrost = realFrost;
      }
    }
  }

  // Whichever window's target date is chronologically closest to today —
  // spring or fall — is the one worth acting on right now. This is what
  // hands guidance over to the fall window once spring's has passed,
  // instead of a crop being stuck showing (or being "due for") its spring
  // advice for the rest of the year.
  candidates.sort((a, b) => windowRank(a, now) - windowRank(b, now));
  return candidates;
}

export interface PlantingWindow {
  season: 'spring' | 'fall';
  /** When it goes in the ground outside (sown or transplanted). */
  outdoorDate: Date;
  /** When to sow indoors, for crops started indoors in this season. */
  indoorDate: Date | null;
  /** True for frost-hardy crops that also get a fall window (lettuce,
   * kale, garlic...). Crops without one are frost-tender. */
  coolSeason: boolean;
  /** Goes out after the last spring frost, i.e. wants warm weather. */
  warmWeather: boolean;
  /** Mild-winter fall windows: still plantable up to this date. */
  until: Date | null;
}

/** Every dated planting window for `crop` around `now` (spring and fall,
 * last/this/next year). Empty without a frost estimate. Used by the
 * "what grows well near you right now" suggestions. */

export function plantingWindowsFor(
  crop: CropKey,
  frostDates: FrostEstimate | null | undefined,
  now: Date = new Date()
): PlantingWindow[] {
  const coolSeason = !!PLANTING_METHOD[crop].fall;
  return candidatesFor(crop, frostDates, now).map((c) => ({
    season: c.season,
    outdoorDate: c.outdoorDate,
    indoorDate: c.window.indoorWeeksFromFrost != null ? addWeeks(c.frostDate, c.window.indoorWeeksFromFrost) : null,
    coolSeason,
    warmWeather: WARM_SEASON_CROPS.has(crop),
    until: c.until ?? null,
  }));
}

export function plantingGuidanceFor(
  crop: CropKey,
  frostDates: FrostEstimate | null | undefined,
  now: Date = new Date()
): PlantingGuidance {
  const info = PLANTING_METHOD[crop];
  const candidates = candidatesFor(crop, frostDates, now);

  if (candidates.length === 0) {
    const fallback = (info.spring ?? info.fall) as SeasonWindow;
    return {
      headline: 'Not planted yet',
      detail: `${fallback.method}. ${fallback.note} Add your location in Settings for exact dates for your zone.`,
      isPastDue: false,
      date: null,
    };
  }

  const chosen = candidates[0];
  const outdoorLabel = formatDate(chosen.outdoorDate);
  const isPastDue = now >= chosen.outdoorDate;
  const label = cropLabel(crop);

  // The headline already says when ("Plant Garlic now", "Plant Garlic around
  // November 25"), so the detail is only how, plus one tip. It used to repeat
  // the date and the advice until it filled the page (TestFlight note
  // 2026-12-04). plantingGuide.test.ts holds every crop to a short length.
  const { method, note, indoorWeeksFromFrost } = chosen.window;
  // Once it's time to plant outside, it's too late to start seeds indoors.
  const howNow = indoorWeeksFromFrost == null ? method : method.startsWith('Direct sow') ? 'Direct sow' : method.includes('sets') ? 'Plant sets or seedlings' : 'Plant seedlings';

  // Inside a mild-winter fall range: plant now, with the real deadline.
  if (chosen.until && isPastDue && now.getTime() <= chosen.until.getTime()) {
    return {
      headline: `Plant ${label} now`,
      detail: `${howNow}, any time until about ${formatDate(chosen.until)}. ${note}`,
      isPastDue: true,
      date: chosen.outdoorDate,
    };
  }

  const detail = isPastDue
    ? `${howNow}. ${note}`
    : indoorWeeksFromFrost != null
      ? `${method} around ${formatDate(addWeeks(chosen.frostDate, indoorWeeksFromFrost))}. Move outside around ${outdoorLabel}. ${note}`
      : `${method}. ${note}`;

  return {
    // A date that's already passed reads as "you missed it" rather than
    // "the window's open, go ahead" — once due, the headline says so
    // directly instead of naming a now-past date. Naming the crop keeps
    // the Home task list (which shows several of these back to back)
    // scannable instead of a repeated, undifferentiated "Plant now".
    headline: isPastDue ? `Plant ${label} now` : `Plant ${label} around ${outdoorLabel}`,
    detail,
    isPastDue,
    date: chosen.outdoorDate,
  };
}

// Hardening off — a week of gradually longer time outdoors so indoor-grown
// seedlings don't get shocked by sun, wind, and cold — is the step
// beginners most often skip and the most common reason transplants die.
// It ends on the transplant date.
const HARDEN_OFF_DAYS = 7;

export interface SeedStartPlan {
  season: 'spring' | 'fall';
  startIndoors: Date;
  hardenOff: Date;
  transplant: Date;
  /** The season window's own care note, e.g. "Transplant seedlings out
   * once nights stay reliably above 50°F." */
  note: string;
}

// How long after a transplant date a season still counts as current —
// a few weeks late is still worth doing; months late, the next season is
// what to plan for.
const TRANSPLANT_GRACE_WEEKS = 4;

/** The start-indoors → harden-off → transplant dates for the next season
 * that hasn't already passed, or null when this crop isn't started indoors
 * in that season, or there's no frost estimate to date it from. Whether
 * the user actually wants these steps (versus buying seedlings) is
 * taskEngine's call, not this one's.
 *
 * Deliberately not plantingGuidanceFor's "nearest season" pick: in
 * October, last spring is nearer than next spring, and a plan dated last
 * spring would tell someone to transplant tomatoes into a frozen garden.
 * Seed starting is planned forward. */
export function seedStartPlan(
  crop: CropKey,
  frostDates: FrostEstimate | null | undefined,
  now: Date = new Date()
): SeedStartPlan | null {
  const chosen = candidatesFor(crop, frostDates, now)
    .sort((a, b) => a.outdoorDate.getTime() - b.outdoorDate.getTime())
    .find((c) => addWeeks(c.until ?? c.outdoorDate, TRANSPLANT_GRACE_WEEKS).getTime() >= now.getTime());
  if (!chosen || chosen.window.indoorWeeksFromFrost == null) return null;
  let frostDate = chosen.frostDate;
  let transplant = chosen.outdoorDate;
  // A mild-winter fall range: if the usual start-indoors date has passed,
  // plan from the real (later) frost instead. If even that sowing date has
  // passed, there's no seed plan for this season: it's time to plant
  // seedlings (the planting guidance says so), not to jump to next spring.
  if (chosen.until && chosen.untilFrost && addWeeks(frostDate, chosen.window.indoorWeeksFromFrost).getTime() < now.getTime()) {
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    if (addWeeks(chosen.untilFrost, chosen.window.indoorWeeksFromFrost).getTime() < startOfToday.getTime()) return null;
    frostDate = chosen.untilFrost;
    transplant = chosen.until;
  }
  return {
    season: chosen.season,
    startIndoors: addWeeks(frostDate, chosen.window.indoorWeeksFromFrost),
    hardenOff: new Date(transplant.getFullYear(), transplant.getMonth(), transplant.getDate() - HARDEN_OFF_DAYS),
    transplant,
    note: chosen.window.note,
  };
}
