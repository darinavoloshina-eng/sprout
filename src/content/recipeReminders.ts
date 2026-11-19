// recipeReminders.ts
// The "almost ready" notification for each star recipe, as written and
// approved with the recipes (plans/kitchen-recipes-batch-1..3.md,
// "Reminder:" lines). Title, then a line that leads with flavor.

import { CropKey } from '../engines/scheduleEngine';

export const RECIPE_REMINDERS: Partial<Record<CropKey, { title: string; body: string }>> = {
  tomatoes: { title: "Your tomatoes are almost ready", body: "Sweet cherry tomatoes on creamy goat cheese toast. Lunch is almost ready." },
  zucchini: { title: "Your zucchini is almost ready", body: "Golden, smoky zucchini with chili and fresh basil. Dinner's almost ready." },
  cucumbers: { title: "Your cucumbers are almost ready", body: "Cool, crunchy cucumbers with sesame and a little chili heat." },
  lettuce: { title: "Your lettuce is ready to pick", body: "Crisp, cool leaves with creamy avocado and a little chili. Salad's almost ready." },
  basil: { title: "Your basil is ready to pick", body: "Fresh basil pesto twirled through spaghetti. Dinner's almost ready." },
  beans: { title: "Your green beans are almost ready", body: "Blistered, nutty green beans with golden garlic." },
  peppers: { title: "Your peppers are almost ready", body: "Sweet, blistered peppers, soft and a little smoky." },
  strawberries: { title: "Your strawberries are ripening", body: "Juicy strawberries with honey and a crack of black pepper. Dessert's almost ready." },
  kale: { title: "Your kale is ready to pick", body: "Creamy, lemony kale with warm crispy chickpeas." },
  radishes: { title: "Your radishes are ready to pull", body: "Crisp, peppery radishes with soft butter and flaky salt." },
  carrots: { title: "Your carrots are almost ready", body: "Sweet roasted carrots with salty feta and pistachios." },
  peas: { title: "Your peas are almost ready", body: "Sweet smashed peas and bright beets on warm rye toast." },
  garlic: { title: "Your garlic is almost ready", body: "Spaghetti glossy with golden garlic and olive oil. Dinner's almost ready." },
  potatoes: { title: "Your potatoes are ready to dig", body: "Golden, crispy wedges tossed with garlic and parsley." },
  chard: { title: "Your chard is ready to pick", body: "Silky, garlicky chard with its rainbow stems." },
  spinach: { title: "Your spinach is ready to pick", body: "Silky, garlicky spinach with a bright squeeze of lemon." },
  broccoli: { title: "Your broccoli is almost ready", body: "Charred, tender broccoli under crispy parmesan crumbs. Dinner's almost ready." },
  brusselssprouts: { title: "Your Brussels sprouts are almost ready", body: "Crispy, nutty sprouts with a glossy honey finish." },
  arugula: { title: "Your arugula is ready to pick", body: "Peppery greens, sweet tomatoes and shaved parmesan. Lunch is almost ready." },
  bokchoy: { title: "Your bok choy is ready to pick", body: "Smoky, charred bok choy with garlic and soy." },
  lemon: { title: "Your lemons are ripening", body: "Silky, tangy lemon curd from your own tree." },
  turnips: { title: "Your turnips are ready to pull", body: "Sweet, glossy roasted turnips with honey and thyme." },
  beets: { title: "Your beets are almost ready", body: "Deep ruby borscht with sour cream and dill. Dinner's almost ready." },
  squash: { title: "Your squash is ready to pick", body: "Golden squash wedges under nutty brown butter and sage." },
  onions: { title: "Your onions are ready to pick", body: "Sticky, sweet onions roasted whole in a balsamic glaze." },
  cauliflower: { title: "Your cauliflower is almost ready", body: "Golden cauliflower steaks with a crisp parmesan crust." },
  cabbage: { title: "Your cabbage is ready to pick", body: "Charred cabbage in lemony butter with a spoon of cool yogurt." },
  leeks: { title: "Your leeks are ready to pick", body: "Silky, sweet leeks braised slowly in butter." },
  sweetpotatoes: { title: "Your sweet potatoes are ready to dig", body: "Caramelized sweet potato wedges with rosemary and chili-lime salt." },
  cilantro: { title: "Your cilantro is ready to pick", body: "A bright green cilantro sauce for eggs, tacos and rice." },
  parsley: { title: "Your parsley is ready to pick", body: "A fresh, lemony tabbouleh that's mostly parsley." },
  blueberries: { title: "Your blueberries are ready to pick", body: "Jammy blueberry compote on warm toast with ricotta." },
  apple: { title: "Your apples are ready to pick", body: "Warm baked apples with a cinnamon walnut crumble." },
};
