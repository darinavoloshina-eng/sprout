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
      note: 'Transplant seedlings out once nights stay reliably above 50°F.',
    },
  },
  cucumbers: {
    spring: {
      method: 'Direct sow, or start indoors for a head start',
      outdoorWeeksFromFrost: 1,
      indoorWeeksFromFrost: -3,
      note: 'Soil should be warm; cold soil stalls germination.',
    },
  },
  lettuce: {
    spring: {
      method: 'Direct sow, or start indoors for a head start',
      outdoorWeeksFromFrost: -2,
      indoorWeeksFromFrost: -6,
      note: 'Tolerates light frost, no need to wait for it to fully pass.',
    },
    fall: {
      method: 'Direct sow, or start seedlings in containers',
      outdoorWeeksFromFrost: -7,
      note: 'Tolerates light frost and often outperforms a spring crop, which tends to bolt as it finishes.',
    },
  },
  carrots: {
    spring: {
      method: 'Direct sow only',
      outdoorWeeksFromFrost: -2,
      note: "Doesn't transplant well. The taproot doesn't like being disturbed.",
    },
    fall: {
      method: 'Direct sow only',
      outdoorWeeksFromFrost: -10,
      note: 'A fall crop is a favorite for a reason: cold weather converts starches to sugar, sweetening the roots.',
    },
  },
  peppers: {
    spring: {
      method: 'Start seeds indoors',
      outdoorWeeksFromFrost: 2,
      indoorWeeksFromFrost: -8,
      note: 'Peppers want warmer soil than tomatoes, give it an extra week or two past last frost.',
    },
  },
  basil: {
    spring: {
      method: 'Start indoors, or direct sow once it warms up',
      outdoorWeeksFromFrost: 1,
      indoorWeeksFromFrost: -6,
      note: 'Very frost-tender; cold sets it back badly.',
    },
  },
  potatoes: {
    spring: {
      method: 'Plant seed potato pieces (with eyes) directly in the ground',
      outdoorWeeksFromFrost: -3,
      note: 'Tolerates light frost.',
    },
  },
  garlic: {
    fall: {
      method: 'Plant cloves directly in the ground',
      outdoorWeeksFromFrost: 3,
      note: 'Plant a few weeks after your first fall frost, before the ground freezes solid. Mulch heavily and it overwinters to harvest next summer. Spring-planted garlic rarely bulbs properly, so fall is really the only window.',
    },
  },
  strawberries: {
    spring: {
      method: 'Plant bare-root crowns or starts directly in the ground',
      outdoorWeeksFromFrost: -3,
      note: 'Grown from crowns, not seed, for a first-year harvest.',
    },
  },
  squash: {
    spring: {
      method: 'Direct sow, or start indoors for a head start',
      outdoorWeeksFromFrost: 1,
      indoorWeeksFromFrost: -3,
      note: 'Soil should be warm.',
    },
  },
  corn: {
    spring: {
      method: 'Direct sow only',
      outdoorWeeksFromFrost: 1,
      note: "Doesn't transplant well.",
    },
  },
  onions: {
    spring: {
      method: 'Start seeds indoors, or plant sets or seedlings',
      outdoorWeeksFromFrost: -3,
      indoorWeeksFromFrost: -11,
      note: 'Get it in as early as the soil can be worked.',
    },
  },
  broccoli: {
    spring: {
      method: 'Start seeds indoors, or buy seedlings',
      outdoorWeeksFromFrost: -1,
      indoorWeeksFromFrost: -6,
      note: 'Tolerates light frost; getting it in before summer heat prevents premature bolting.',
    },
    fall: {
      method: 'Start seeds indoors, or buy seedlings',
      outdoorWeeksFromFrost: -12,
      indoorWeeksFromFrost: -18,
      note: 'Fall broccoli often tastes sweeter than spring, since cool weather curbs bitterness. Protect the head if a hard frost threatens.',
    },
  },
  cauliflower: {
    spring: {
      method: 'Start seeds indoors, or buy seedlings',
      outdoorWeeksFromFrost: -1,
      indoorWeeksFromFrost: -6,
      note: 'Needs steady, unchecked growth; a check in growth from cold or heat causes small heads.',
    },
    fall: {
      method: 'Start seeds indoors, or buy seedlings',
      outdoorWeeksFromFrost: -13,
      indoorWeeksFromFrost: -19,
      note: 'A late-summer heat wave can stress young transplants, so keep them consistently watered while they establish for the cool finish ahead.',
    },
  },
  cabbage: {
    spring: {
      method: 'Start seeds indoors, or buy seedlings',
      outdoorWeeksFromFrost: -1,
      indoorWeeksFromFrost: -6,
      note: 'Tolerates light frost; plant early for a head before summer heat.',
    },
    fall: {
      method: 'Start seeds indoors, or buy seedlings',
      outdoorWeeksFromFrost: -11,
      indoorWeeksFromFrost: -17,
      note: 'A favorite second-season crop: cool fall weather tends to produce firmer, sweeter heads than spring does.',
    },
  },
  kale: {
    spring: {
      method: 'Direct sow, or start indoors for a head start',
      outdoorWeeksFromFrost: -2,
      indoorWeeksFromFrost: -7,
      note: 'Very cold-hardy, can go in weeks before last frost.',
    },
    fall: {
      method: 'Direct sow, or start seedlings',
      outdoorWeeksFromFrost: -9,
      note: 'Very cold-hardy; flavor actually improves after a light frost.',
    },
  },
  spinach: {
    spring: {
      method: 'Direct sow',
      outdoorWeeksFromFrost: -3,
      note: 'Bolts fast in heat; get it in as early as the soil can be worked.',
    },
    fall: {
      method: 'Direct sow',
      outdoorWeeksFromFrost: -6,
      note: 'One of the most frost-tolerant crops there is, a fall crop can often be picked well past the first frost.',
    },
  },
  chard: {
    spring: {
      method: 'Direct sow, or start indoors for a head start',
      outdoorWeeksFromFrost: -1,
      indoorWeeksFromFrost: -5,
      note: 'More heat-tolerant than spinach and keeps producing leaves all season.',
    },
    fall: {
      method: 'Direct sow, or start seedlings',
      outdoorWeeksFromFrost: -8,
      note: 'Tolerates a light frost and keeps producing into cooler weather better than most greens.',
    },
  },
  beets: {
    spring: {
      method: 'Direct sow only',
      outdoorWeeksFromFrost: -2,
      note: 'Soak seed clusters overnight before sowing to speed germination.',
    },
    fall: {
      method: 'Direct sow only',
      outdoorWeeksFromFrost: -8,
      note: 'Roots grown in cooler fall weather are often sweeter than a spring crop.',
    },
  },
  radishes: {
    spring: {
      method: 'Direct sow only',
      outdoorWeeksFromFrost: -3,
      note: 'Very fast, ready in weeks. Sow in succession for a steady supply.',
    },
    fall: {
      method: 'Direct sow only',
      outdoorWeeksFromFrost: -11,
      note: 'So fast (25-30 days) that it works as a repeat, succession-sow crop from late summer through most of fall, not a one-shot planting.',
    },
  },
  turnips: {
    spring: {
      method: 'Direct sow only',
      outdoorWeeksFromFrost: -3,
      note: 'Tolerates light frost; thin seedlings so roots have room to size up.',
    },
    fall: {
      method: 'Direct sow only',
      outdoorWeeksFromFrost: -6,
      note: 'A classic fall crop, roots sweeten after a light frost.',
    },
  },
  rutabaga: {
    spring: {
      method: 'Direct sow only',
      outdoorWeeksFromFrost: -1,
      note: 'Slower and larger than turnips; give it a longer runway before fall.',
    },
    fall: {
      method: 'Direct sow only',
      outdoorWeeksFromFrost: -12,
      note: 'Slower than turnips, so give it more runway before frost; flavor improves with cold.',
    },
  },
  kohlrabi: {
    spring: {
      method: 'Direct sow, or start indoors for a head start',
      outdoorWeeksFromFrost: -2,
      indoorWeeksFromFrost: -7,
      note: 'Harvest while the bulb is still small; oversized ones turn woody.',
    },
    fall: {
      method: 'Direct sow, or start seedlings',
      outdoorWeeksFromFrost: -8,
      note: 'Handles light frost well, and the bulb stays milder in cool weather.',
    },
  },
  peas: {
    spring: {
      method: 'Direct sow only',
      outdoorWeeksFromFrost: -3,
      note: 'Cold-tolerant and heat-averse; get it in as early as possible.',
    },
    fall: {
      method: 'Direct sow only',
      outdoorWeeksFromFrost: -9,
      note: 'Trickier than a spring crop since it starts in lingering summer heat, but pods finish in the cool weather peas actually prefer.',
    },
  },
  beans: {
    spring: {
      method: 'Direct sow only',
      outdoorWeeksFromFrost: 1,
      note: 'Frost-tender; seeds rot in cold, wet soil, so wait until it has truly warmed up.',
    },
  },
  zucchini: {
    spring: {
      method: 'Direct sow, or start indoors for a head start',
      outdoorWeeksFromFrost: 1,
      indoorWeeksFromFrost: -3,
      note: 'Extremely productive once it gets going; check on it daily.',
    },
  },
  pumpkin: {
    spring: {
      method: 'Direct sow',
      outdoorWeeksFromFrost: 1,
      note: 'Needs a long season and plenty of room to sprawl.',
    },
  },
  eggplant: {
    spring: {
      method: 'Start seeds indoors',
      outdoorWeeksFromFrost: 2,
      indoorWeeksFromFrost: -8,
      note: 'Slow to start and wants consistently warm soil, similar timing to peppers.',
    },
  },
  celery: {
    spring: {
      method: 'Start seeds indoors',
      outdoorWeeksFromFrost: 1,
      indoorWeeksFromFrost: -9,
      note: 'Slow to start and thirsty throughout; do not let it dry out even briefly. Wait for milder nights to plant out: a week or more of nights in the 40s can make it bolt.',
    },
  },
  asparagus: {
    spring: {
      method: 'Plant crowns directly in the ground',
      outdoorWeeksFromFrost: -1,
      note: "A perennial: crowns planted now won't be harvestable until year three, so this tracks the establishment year.",
    },
  },
  brusselssprouts: {
    spring: {
      method: 'Start seeds indoors, or buy seedlings',
      outdoorWeeksFromFrost: 0,
      indoorWeeksFromFrost: -6,
      note: 'A long-season crop; sprouts actually sweeten after a light frost in fall, so this one planting already carries you into the second season.',
    },
    // The way most gardeners grow it: planted in late summer or fall, it
    // matures in cool weather and frost sweetens the sprouts. Spring
    // plantings often size up in summer heat and turn loose and bitter.
    fall: {
      method: 'Plant seedlings, or start seeds indoors',
      outdoorWeeksFromFrost: -12,
      indoorWeeksFromFrost: -18,
      note: 'The best season for brussels sprouts: they mature in cool weather, and a few light frosts make them sweeter. Harvest from the bottom of the stalk up.',
    },
  },
  leeks: {
    spring: {
      method: 'Start seeds indoors, or buy seedlings',
      outdoorWeeksFromFrost: -2,
      indoorWeeksFromFrost: -10,
      note: 'Slow-growing; hill soil around the stem as it grows to blanch it white.',
    },
    fall: {
      method: 'Plant seedlings',
      outdoorWeeksFromFrost: -16,
      note: 'Planted by late summer, leeks size up through fall and hold in the ground into winter, so you can pull them as you need them.',
    },
  },
  okra: {
    spring: {
      method: 'Direct sow',
      outdoorWeeksFromFrost: 2,
      note: "Loves heat; don't rush it into cold soil, seeds will just sit there.",
    },
  },
  sweetpotatoes: {
    spring: {
      method: 'Plant slips (rooted cuttings), not seed',
      outdoorWeeksFromFrost: 3,
      note: 'Wait until soil is thoroughly warm before planting slips.',
    },
  },
  watermelon: {
    spring: {
      method: 'Direct sow, or start indoors for a head start',
      outdoorWeeksFromFrost: 2,
      indoorWeeksFromFrost: -2, // 4 weeks indoors: melons sulk if their roots outgrow the pot
      note: 'Needs warm soil and a long season.',
    },
  },
  cantaloupe: {
    spring: {
      method: 'Direct sow, or start indoors for a head start',
      outdoorWeeksFromFrost: 2,
      indoorWeeksFromFrost: -2, // 4 weeks indoors: melons sulk if their roots outgrow the pot
      note: 'Similar needs to watermelon, but a shorter season.',
    },
  },
  arugula: {
    spring: {
      method: 'Direct sow',
      outdoorWeeksFromFrost: -2,
      note: 'Fast and bolt-prone; sow every couple weeks for a steady supply.',
    },
    fall: {
      method: 'Direct sow',
      outdoorWeeksFromFrost: -11,
      note: "Fast enough to sow every couple weeks from late summer through fall. Cool weather also slows bolting, so it holds longer than a spring crop.",
    },
  },
  collards: {
    spring: {
      method: 'Direct sow, or start indoors for a head start',
      outdoorWeeksFromFrost: -2,
      indoorWeeksFromFrost: -7,
      note: 'More cold- and heat-tolerant than most greens, a forgiving crop.',
    },
    fall: {
      method: 'Direct sow, or start seedlings',
      outdoorWeeksFromFrost: -9,
      note: 'Like kale, flavor sweetens after a light frost.',
    },
  },
  bokchoy: {
    spring: {
      method: 'Direct sow, or start indoors for a head start',
      outdoorWeeksFromFrost: -2,
      indoorWeeksFromFrost: -6,
      note: 'Fast-growing but bolts quickly once heat arrives, so plant early.',
    },
    fall: {
      method: 'Direct sow, or start seedlings',
      outdoorWeeksFromFrost: -7,
      note: "Bolts less in fall's cooling temperatures than it does in spring's warming ones.",
    },
  },
  cilantro: {
    spring: {
      method: 'Direct sow',
      outdoorWeeksFromFrost: -1,
      note: 'Bolts fast in heat; sow every few weeks instead of one big batch.',
    },
    fall: {
      method: 'Direct sow',
      outdoorWeeksFromFrost: -7,
      note: "Actually an easier season for cilantro than spring: it bolts fast in heat, and fall's cooling weather holds it longer.",
    },
  },
  dill: {
    spring: {
      method: 'Direct sow',
      outdoorWeeksFromFrost: -1,
      note: 'Bolts in heat like cilantro, so plant in succession.',
    },
    fall: {
      method: 'Direct sow',
      outdoorWeeksFromFrost: -6,
      note: "Cooler fall weather slows the bolting that cuts a spring crop short.",
    },
  },
  parsley: {
    spring: {
      method: 'Direct sow, or start indoors for a head start',
      outdoorWeeksFromFrost: -2,
      indoorWeeksFromFrost: -10,
      note: 'Slow to germinate; be patient, it can take a few weeks to sprout.',
    },
    fall: {
      method: 'Direct sow, or start seedlings',
      outdoorWeeksFromFrost: -10,
      note: 'Slow to start, but cold-hardy enough that a fall planting often overwinters in milder climates.',
    },
  },
  chives: {
    spring: {
      method: 'Direct sow, or start indoors for a head start',
      outdoorWeeksFromFrost: -2,
      indoorWeeksFromFrost: -8,
      note: 'Easygoing and cold-tolerant; comes back reliably once established.',
    },
  },
  mint: {
    spring: {
      method: 'Start from a nursery start, not seed',
      outdoorWeeksFromFrost: -1,
      note: 'Spreads aggressively. Grow it in a container unless you want it everywhere.',
    },
  },
  rosemary: {
    spring: {
      method: 'Start from a nursery start; seed is slow and unreliable',
      outdoorWeeksFromFrost: 0,
      note: "Drought-tolerant once established; go easy on water, it dislikes wet roots.",
    },
  },
  thyme: {
    spring: {
      method: 'Start from a nursery start; seed is slow and unreliable',
      outdoorWeeksFromFrost: 0,
      note: 'Drought-tolerant like rosemary, so do not overwater.',
    },
  },
  oregano: {
    spring: {
      method: 'Start from a nursery start; seed is slow and unreliable',
      outdoorWeeksFromFrost: 0,
      note: 'Drought-tolerant once established, more flavorful when grown a little lean.',
    },
  },
  sage: {
    spring: {
      method: 'Start from a nursery start; seed is slow and unreliable',
      outdoorWeeksFromFrost: 0,
      note: 'Drought-tolerant once established; needs good drainage more than frequent water.',
    },
  },
  blueberries: {
    spring: {
      method: 'Plant a potted bush, not seed',
      outdoorWeeksFromFrost: -1,
      note: 'A perennial. Needs acidic soil; expect a light harvest this first year.',
    },
  },
  raspberries: {
    spring: {
      method: 'Plant bare-root canes',
      outdoorWeeksFromFrost: -2,
      note: 'A perennial. This first season is mostly about establishing; fuller harvests come next year.',
    },
  },
  blackberries: {
    spring: {
      method: 'Plant bare-root canes',
      outdoorWeeksFromFrost: -2,
      note: 'A perennial. This first season is mostly about establishing; fuller harvests come next year.',
    },
  },
  grapes: {
    spring: {
      method: 'Plant a bare-root or potted vine',
      outdoorWeeksFromFrost: -1,
      note: 'A perennial vine that needs a trellis or arbor to climb. Expect little to no fruit this first year while it establishes.',
    },
  },
  rhubarb: {
    spring: {
      method: 'Plant crowns directly in the ground',
      outdoorWeeksFromFrost: -2,
      note: "A perennial: don't harvest any stalks this first year, let it build strength for years of harvests to come. Only the stalks are edible; the leaves are toxic and belong in the compost, not the kitchen.",
    },
  },
  figs: {
    spring: {
      method: 'Plant a potted or bare-root tree',
      outdoorWeeksFromFrost: 0,
      note: 'A perennial that fruits best in warm climates. In colder zones, grow it in a large container you can move to shelter for winter.',
    },
  },
  lemon: {
    spring: {
      method: 'Plant a potted tree',
      outdoorWeeksFromFrost: 1,
      note: 'Very frost-tender. In climates with real winters, keep it in a container you can bring indoors near a sunny window before the first frost.',
    },
  },
  lime: {
    spring: {
      method: 'Plant a potted tree',
      outdoorWeeksFromFrost: 1,
      note: 'Even more cold-sensitive than lemon. Grow it in a container you can move indoors well before frost.',
    },
  },
  orange: {
    spring: {
      method: 'Plant a potted tree',
      outdoorWeeksFromFrost: 1,
      note: 'Frost-tender like other citrus. A container you can bring in for winter is the safest bet outside warm climates.',
    },
  },
  kumquat: {
    spring: {
      method: 'Plant a potted tree',
      outdoorWeeksFromFrost: 0,
      note: 'The most cold-hardy citrus, tolerating a brief light frost, but still safest overwintered indoors or in a sheltered spot outside true citrus climates.',
    },
  },
  olive: {
    spring: {
      method: 'Plant a potted or bare-root tree',
      outdoorWeeksFromFrost: 0,
      note: 'More cold-tolerant than citrus once established, but young trees and containers still benefit from winter shelter outside mild climates.',
    },
  },
  avocado: {
    spring: {
      method: 'Plant a potted tree',
      outdoorWeeksFromFrost: 2,
      note: 'Very frost-tender, especially while young. Grow it in a container you can bring indoors, and expect it to take several years to fruit.',
    },
  },
  pomegranate: {
    spring: {
      method: 'Plant a potted or bare-root tree',
      outdoorWeeksFromFrost: -1,
      note: 'More cold-hardy than citrus, but a container still lets you shelter it through hard freezes outside its favored warm, dry climates.',
    },
  },
  peach: {
    spring: {
      method: 'Plant a bare-root or potted tree while still dormant',
      outdoorWeeksFromFrost: -2,
      note: 'Cold-hardy while dormant, so it goes in before your last frost rather than after. Full sun and good drainage matter more than warmth at planting time. Most varieties are self-fruitful, so you do not need a second tree.',
    },
  },
  cherry: {
    spring: {
      method: 'Plant a bare-root or potted tree while still dormant',
      outdoorWeeksFromFrost: -2,
      note: 'Cold-hardy while dormant, so it goes in before your last frost rather than after. Sweet cherries often need a second tree nearby for cross-pollination; sour (pie) cherries are usually self-fruitful on their own.',
    },
  },
  apple: {
    spring: {
      method: 'Plant a bare-root or potted tree while still dormant',
      outdoorWeeksFromFrost: -2,
      note: 'Cold-hardy while dormant, so it goes in before your last frost rather than after. Most apples need a second apple (or crabapple) of a different variety nearby for pollination, so check the tag or plant two.',
    },
  },
  pear: {
    spring: {
      method: 'Plant a bare-root or potted tree while still dormant',
      outdoorWeeksFromFrost: -2,
      note: 'Cold-hardy while dormant, so it goes in before your last frost rather than after. Most pears need a second variety nearby for pollination.',
    },
  },
  plum: {
    spring: {
      method: 'Plant a bare-root or potted tree while still dormant',
      outdoorWeeksFromFrost: -2,
      note: 'Cold-hardy while dormant, so it goes in before your last frost rather than after. European plums are usually self-fruitful; Japanese plums usually need a second variety nearby.',
    },
  },
  greenonions: {
    spring: {
      method: 'Direct sow, or plant sets',
      outdoorWeeksFromFrost: -4,
      note: 'Tough and cold-tolerant, so they go in as soon as the soil can be worked. Great in a pot, too.',
    },
    fall: {
      method: 'Direct sow, or plant sets',
      outdoorWeeksFromFrost: -8,
      note: 'A fall sowing gives you green onions well into the cold months.',
    },
  },
  tomatillos: {
    spring: {
      method: 'Start seeds indoors, or buy seedlings',
      outdoorWeeksFromFrost: 1,
      indoorWeeksFromFrost: -6,
      note: 'Grows just like a tomato. Plant at least two: one tomatillo on its own rarely sets fruit.',
    },
  },
  marigold: {
    spring: {
      method: 'Direct sow, or start indoors for a head start',
      outdoorWeeksFromFrost: 1,
      indoorWeeksFromFrost: -6,
      note: 'Thrives in heat once established. A classic vegetable-garden companion, its scent is said to help keep some pests away.',
    },
  },
  zinnia: {
    spring: {
      method: 'Direct sow, or start indoors for a head start',
      outdoorWeeksFromFrost: 1,
      indoorWeeksFromFrost: -4,
      note: 'Fast and prolific, one of the easiest cut flowers to grow from seed.',
    },
  },
  sunflower: {
    spring: {
      method: 'Direct sow only',
      outdoorWeeksFromFrost: 1,
      note: "Doesn't transplant well thanks to a deep taproot, so sow it directly where it will grow.",
    },
  },
  cosmos: {
    spring: {
      method: 'Direct sow, or start indoors for a head start',
      outdoorWeeksFromFrost: 1,
      indoorWeeksFromFrost: -5,
      note: 'Thrives in poor soil and heat. Rich soil or heavy feeding gives lots of foliage but fewer flowers.',
    },
  },
  nasturtium: {
    spring: {
      method: 'Direct sow only',
      outdoorWeeksFromFrost: 1,
      note: "Doesn't transplant well. Both the leaves and flowers are edible, with a peppery, watercress-like bite.",
    },
  },
  pansy: {
    spring: {
      method: 'Direct sow, or start indoors for a head start',
      outdoorWeeksFromFrost: -3,
      indoorWeeksFromFrost: -12,
      note: 'Tolerates light frost and cool weather, but struggles once summer heat arrives.',
    },
    fall: {
      method: 'Direct sow, or start seedlings',
      outdoorWeeksFromFrost: -6,
      note: 'A classic fall planting in mild climates, where it often blooms right through a light winter.',
    },
  },
  dahlias: {
    spring: {
      method: 'Plant tubers directly in the ground',
      outdoorWeeksFromFrost: 2,
      note: 'Tubers rot in cold, wet soil, so wait until it has truly warmed up. In freezing climates, dig up and store the tubers indoors after the first fall frost.',
    },
  },
  other: {
    spring: {
      method: 'Check the seed packet or plant tag',
      outdoorWeeksFromFrost: 0,
      note: 'Timing varies a lot by plant. Around your last frost date is a reasonable default.',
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

  // Inside a mild-winter fall range: plant now, with the real deadline.
  if (chosen.until && isPastDue && now.getTime() <= chosen.until.getTime()) {
    return {
      headline: `Plant ${label} now`,
      detail: `${chosen.window.method}. With your mild winters, any time until about ${formatDate(chosen.until)} works. ${chosen.window.note}`,
      isPastDue: true,
      date: chosen.outdoorDate,
    };
  }

  let detail: string;
  if (chosen.window.indoorWeeksFromFrost != null) {
    const indoorLabel = formatDate(addWeeks(chosen.frostDate, chosen.window.indoorWeeksFromFrost));
    const frostPhrase = chosen.season === 'spring' ? 'after your last frost' : 'before your first fall frost';
    detail = isPastDue
      ? `${chosen.window.method}. The window opened around ${indoorLabel} indoors, moving outside around ${outdoorLabel}. Plant now if you haven't yet. ${chosen.window.note}`
      : `${chosen.window.method} around ${indoorLabel}. Move outside around ${outdoorLabel}, ${frostPhrase}. ${chosen.window.note}`;
  } else {
    detail = isPastDue
      ? `${chosen.window.method}. The window opened around ${outdoorLabel}. Plant it now. ${chosen.window.note}`
      : `${chosen.window.method}, around ${outdoorLabel}. ${chosen.window.note}`;
  }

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
