// kitchen.ts
// What a pick is worth at the store, how to log one without a scale, and
// how to keep it (plans/harvest-to-kitchen.md).
//
// Prices are rough average US grocery prices for regular (not organic)
// produce, per pound, from the USDA Economic Research Service's fruit and
// vegetable price series with typical store prices filling the gaps
// (herbs, tomatillos, kohlrabi). The app always labels them "about ... at
// the store". Refresh once a year.
//
// Logging by count: an average weight per item ("4 cucumbers" is about
// 2.4 lb), or, for greens, herbs and small fruit nobody counts, a handful /
// a bowl / a big bowl.

import { CropKey } from '../engines/scheduleEngine';

export type Scoop = 'handful' | 'bowl' | 'bigBowl';

export type PickMeasure =
  /** Counted one by one: average pounds per item. */
  | { kind: 'each'; lbs: number; one: string; many: string }
  /** Scooped: pounds for a handful, a bowl and a big bowl. */
  | { kind: 'scoop'; lbs: Record<Scoop, number> };

const GREENS: PickMeasure = { kind: 'scoop', lbs: { handful: 0.1, bowl: 0.25, bigBowl: 0.5 } };
const HERBS: PickMeasure = { kind: 'scoop', lbs: { handful: 0.06, bowl: 0.15, bigBowl: 0.3 } };
const BERRIES: PickMeasure = { kind: 'scoop', lbs: { handful: 0.15, bowl: 0.5, bigBowl: 1 } };
const PODS: PickMeasure = { kind: 'scoop', lbs: { handful: 0.15, bowl: 0.5, bigBowl: 1 } };
const each = (lbs: number, one: string, many: string): PickMeasure => ({ kind: 'each', lbs, one, many });

export interface KitchenInfo {
  /** Average US store price, dollars per pound. */
  pricePerLb: number;
  measure: PickMeasure;
  /** How to keep it, for crops without a star recipe (the recipe's own
   * "Keep it" line covers the rest). */
  keep?: string;
}

export const KITCHEN: Partial<Record<CropKey, KitchenInfo>> = {
  tomatoes: { pricePerLb: 2.5, measure: each(0.3, 'tomato', 'tomatoes') },
  cucumbers: { pricePerLb: 1.8, measure: each(0.6, 'cucumber', 'cucumbers') },
  lettuce: { pricePerLb: 2.8, measure: GREENS },
  carrots: { pricePerLb: 1.2, measure: each(0.15, 'carrot', 'carrots') },
  peppers: { pricePerLb: 3, measure: each(0.35, 'pepper', 'peppers') },
  basil: { pricePerLb: 30, measure: HERBS },
  potatoes: { pricePerLb: 1, measure: each(0.4, 'potato', 'potatoes') },
  garlic: { pricePerLb: 5, measure: each(0.12, 'head', 'heads') },
  strawberries: { pricePerLb: 3.5, measure: BERRIES },
  squash: { pricePerLb: 1.5, measure: each(2.5, 'squash', 'squash') },
  corn: {
    pricePerLb: 1.2,
    measure: each(0.5, 'ear', 'ears'),
    keep: "Cook it the day you pick it; the sugar starts turning to starch within hours. If you have to wait, keep the ears in their husks in the fridge for a day or two.",
  },
  onions: { pricePerLb: 1.2, measure: each(0.5, 'onion', 'onions') },
  broccoli: { pricePerLb: 2.2, measure: each(1, 'head', 'heads') },
  cauliflower: { pricePerLb: 2, measure: each(2, 'head', 'heads') },
  cabbage: { pricePerLb: 0.9, measure: each(2.5, 'head', 'heads') },
  kale: { pricePerLb: 3.5, measure: GREENS },
  spinach: { pricePerLb: 4.5, measure: GREENS },
  chard: { pricePerLb: 3.5, measure: GREENS },
  beets: { pricePerLb: 1.5, measure: each(0.3, 'beet', 'beets') },
  radishes: { pricePerLb: 2.5, measure: each(0.04, 'radish', 'radishes') },
  turnips: { pricePerLb: 1.5, measure: each(0.4, 'turnip', 'turnips') },
  rutabaga: {
    pricePerLb: 1.5,
    measure: each(1.5, 'rutabaga', 'rutabagas'),
    keep: "Trim the tops and keep in a bag in the fridge's crisper drawer. Keeps for weeks, and for months somewhere cold.",
  },
  kohlrabi: {
    pricePerLb: 2.5,
    measure: each(0.6, 'kohlrabi', 'kohlrabi'),
    keep: 'Cut off the leaves (cook them like kale) and keep the bulbs in a bag in the fridge. Good for a few weeks.',
  },
  peas: { pricePerLb: 4, measure: PODS },
  beans: { pricePerLb: 2.8, measure: PODS },
  zucchini: { pricePerLb: 1.8, measure: each(0.5, 'zucchini', 'zucchini') },
  pumpkin: {
    pricePerLb: 0.9,
    measure: each(4, 'pumpkin', 'pumpkins'),
    keep: 'Cure in a warm, dry spot for 1 to 2 weeks, then store somewhere cool and dry. Keeps for months; check now and then for soft spots.',
  },
  eggplant: {
    pricePerLb: 2.2,
    measure: each(1, 'eggplant', 'eggplants'),
    keep: 'On the counter for a day or two, or the warmest part of the fridge for up to 5 days. Too cold and it turns soft and brown.',
  },
  okra: {
    pricePerLb: 4,
    measure: PODS,
    keep: 'Dry, in a paper bag in the fridge. Use within 2 or 3 days, and wash it only right before cooking so it stays crisp.',
  },
  watermelon: {
    pricePerLb: 0.5,
    measure: each(10, 'watermelon', 'watermelons'),
    keep: 'Whole, on the counter and out of the sun, for about a week. Once cut, wrap it and keep it in the fridge; best within 3 or 4 days.',
  },
  cantaloupe: {
    pricePerLb: 1,
    measure: each(3, 'cantaloupe', 'cantaloupes'),
    keep: "It's ripe when it slips off the vine and smells sweet. A day or two on the counter, then the fridge for up to 5 days.",
  },
  leeks: { pricePerLb: 2.8, measure: each(0.5, 'leek', 'leeks') },
  sweetpotatoes: { pricePerLb: 1.3, measure: each(0.6, 'sweet potato', 'sweet potatoes') },
  celery: {
    pricePerLb: 1.5,
    measure: each(2, 'head', 'heads'),
    keep: 'Wrap it in foil rather than plastic and keep it in the fridge. It stays crisp for 2 weeks or more.',
  },
  asparagus: {
    pricePerLb: 3.5,
    measure: { kind: 'scoop', lbs: { handful: 0.25, bowl: 0.5, bigBowl: 1 } },
    keep: 'Stand the spears in a jar with an inch of water, cover loosely, and keep in the fridge. Best within 3 or 4 days.',
  },
  brusselssprouts: { pricePerLb: 3, measure: PODS },
  arugula: { pricePerLb: 8, measure: GREENS },
  collards: {
    pricePerLb: 2.5,
    measure: GREENS,
    keep: 'Unwashed, wrapped in a damp towel in a bag in the fridge. Best within a week. A touch of frost makes them sweeter.',
  },
  bokchoy: { pricePerLb: 2.2, measure: each(0.75, 'head', 'heads') },
  cilantro: { pricePerLb: 10, measure: HERBS },
  parsley: { pricePerLb: 10, measure: HERBS },
  mint: {
    pricePerLb: 30,
    measure: HERBS,
    keep: 'Stand the stems in a jar of water, loosely covered, on the counter or in the fridge. Up to a week.',
  },
  rosemary: {
    pricePerLb: 35,
    measure: HERBS,
    keep: 'Wrap in a slightly damp paper towel in a bag in the fridge, up to 2 weeks. Or hang a bunch somewhere airy to dry.',
  },
  thyme: {
    pricePerLb: 35,
    measure: HERBS,
    keep: 'Wrap in a slightly damp paper towel in a bag in the fridge, up to 2 weeks. Small bunches dry well for winter.',
  },
  oregano: {
    pricePerLb: 35,
    measure: HERBS,
    keep: 'Fresh, in a damp towel in the fridge for about a week. It dries beautifully: hang bunches somewhere airy and dark.',
  },
  dill: {
    pricePerLb: 20,
    measure: HERBS,
    keep: 'Stand the stems in a jar of water in the fridge, loosely covered, for up to a week. Chopped dill freezes well.',
  },
  chives: {
    pricePerLb: 30,
    measure: HERBS,
    keep: 'Wrap in a damp paper towel in a bag in the fridge. Best within a week. Snip with scissors as you need them.',
  },
  sage: {
    pricePerLb: 35,
    measure: HERBS,
    keep: 'Wrap in a damp paper towel in a bag in the fridge for about a week, or dry the leaves for winter.',
  },
  blueberries: { pricePerLb: 4.5, measure: BERRIES },
  raspberries: {
    pricePerLb: 8,
    measure: BERRIES,
    keep: "Don't wash them until you eat them. Spread them in one layer in a towel-lined container in the fridge; best within 2 days. Freeze extras on a tray.",
  },
  blackberries: {
    pricePerLb: 7,
    measure: BERRIES,
    keep: 'Unwashed, in a single layer in the fridge. Best within 2 or 3 days. Freeze extras on a tray, then bag them.',
  },
  grapes: {
    pricePerLb: 2.8,
    measure: each(1, 'bunch', 'bunches'),
    keep: 'Unwashed, in a bowl or bag in the fridge, for 1 to 2 weeks. Rinse just before eating.',
  },
  rhubarb: {
    pricePerLb: 4,
    measure: each(0.25, 'stalk', 'stalks'),
    keep: 'Twist off the stalks and throw away the leaves; they are poisonous. Keep the stalks in a bag in the fridge for up to 2 weeks.',
  },
  figs: {
    pricePerLb: 7,
    measure: each(0.12, 'fig', 'figs'),
    keep: 'Pick them when soft and drooping. They bruise easily: one layer in the fridge, best within 2 days.',
  },
  lemon: { pricePerLb: 2.8, measure: each(0.25, 'lemon', 'lemons') },
  lime: {
    pricePerLb: 2.5,
    measure: each(0.15, 'lime', 'limes'),
    keep: 'On the counter for a week, or in a bag in the fridge for up to a month. Ripe limes also hold on the tree for weeks.',
  },
  orange: {
    pricePerLb: 1.5,
    measure: each(0.4, 'orange', 'oranges'),
    keep: 'On the counter for about a week, or in the fridge for 3 to 4 weeks. Ripe oranges hold well on the tree too.',
  },
  kumquat: {
    pricePerLb: 6,
    measure: BERRIES,
    keep: 'On the counter for a few days, or in a bag in the fridge for up to 2 weeks. Eat them whole, skin and all.',
  },
  olive: {
    pricePerLb: 5,
    measure: BERRIES,
    keep: "Fresh olives are far too bitter to eat. They need curing in brine for several weeks before they're ready.",
  },
  avocado: {
    pricePerLb: 3,
    measure: each(0.4, 'avocado', 'avocados'),
    keep: 'Avocados ripen off the tree. Leave picked ones on the counter until they give a little, about a week, then keep ripe ones in the fridge for 2 or 3 days.',
  },
  pomegranate: {
    pricePerLb: 3.5,
    measure: each(0.6, 'pomegranate', 'pomegranates'),
    keep: 'Whole on the counter for a couple of weeks, or in the fridge for up to 2 months. The seeds keep about 5 days in the fridge.',
  },
  peach: {
    pricePerLb: 2.5,
    measure: each(0.33, 'peach', 'peaches'),
    keep: 'Ripen on the counter, stem side down. Once soft, eat them or move them to the fridge; best within 3 days.',
  },
  cherry: {
    pricePerLb: 5,
    measure: BERRIES,
    keep: 'Unwashed, in the fridge, best within a week. Pick them with the stems on; they keep longer.',
  },
  apple: { pricePerLb: 1.8, measure: each(0.4, 'apple', 'apples') },
  pear: {
    pricePerLb: 1.8,
    measure: each(0.45, 'pear', 'pears'),
    keep: "Pick pears firm and ripen them on the counter; they ripen from the inside out. When the neck gives to a gentle press, they're ready.",
  },
  plum: {
    pricePerLb: 2.5,
    measure: each(0.15, 'plum', 'plums'),
    keep: 'Ripen on the counter until they give a little, then keep them in the fridge for up to 5 days.',
  },
  greenonions: {
    pricePerLb: 4,
    measure: each(0.25, 'bunch', 'bunches'),
    keep: 'Wrap in a damp paper towel in a bag in the fridge, about a week. Or stand the roots in a glass of water and they regrow.',
  },
  tomatillos: {
    pricePerLb: 2.5,
    measure: each(0.1, 'tomatillo', 'tomatillos'),
    keep: 'Leave the husks on and keep them in a paper bag in the fridge for up to 2 weeks.',
  },
};
