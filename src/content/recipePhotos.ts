// recipePhotos.ts
// The finished-dish photo for each star recipe (assets/recipes, 1000 x 750).
// Kept apart from recipes.ts so that file stays plain data the tests can load.

import { ImageSourcePropType } from 'react-native';
import { CropKey } from '../engines/scheduleEngine';

const RECIPE_PHOTOS: Partial<Record<CropKey, ImageSourcePropType>> = {
  apple: require('../../assets/recipes/apple.jpg'),
  arugula: require('../../assets/recipes/arugula.jpg'),
  avocado: require('../../assets/recipes/avocado.jpg'),
  basil: require('../../assets/recipes/basil.jpg'),
  beans: require('../../assets/recipes/beans.jpg'),
  beets: require('../../assets/recipes/beets.jpg'),
  blueberries: require('../../assets/recipes/blueberries.jpg'),
  bokchoy: require('../../assets/recipes/bokchoy.jpg'),
  broccoli: require('../../assets/recipes/broccoli.jpg'),
  brusselssprouts: require('../../assets/recipes/brusselssprouts.jpg'),
  cabbage: require('../../assets/recipes/cabbage.jpg'),
  cantaloupe: require('../../assets/recipes/cantaloupe.jpg'),
  carrots: require('../../assets/recipes/carrots.jpg'),
  cauliflower: require('../../assets/recipes/cauliflower.jpg'),
  celery: require('../../assets/recipes/celery.jpg'),
  chard: require('../../assets/recipes/chard.jpg'),
  cilantro: require('../../assets/recipes/cilantro.jpg'),
  cucumbers: require('../../assets/recipes/cucumbers.jpg'),
  eggplant: require('../../assets/recipes/eggplant.jpg'),
  garlic: require('../../assets/recipes/garlic.jpg'),
  kale: require('../../assets/recipes/kale.jpg'),
  leeks: require('../../assets/recipes/leeks.jpg'),
  lemon: require('../../assets/recipes/lemon.jpg'),
  lettuce: require('../../assets/recipes/lettuce.jpg'),
  okra: require('../../assets/recipes/okra.jpg'),
  onions: require('../../assets/recipes/onions.jpg'),
  parsley: require('../../assets/recipes/parsley.jpg'),
  peas: require('../../assets/recipes/peas.jpg'),
  peppers: require('../../assets/recipes/peppers.jpg'),
  potatoes: require('../../assets/recipes/potatoes.jpg'),
  radishes: require('../../assets/recipes/radishes.jpg'),
  spinach: require('../../assets/recipes/spinach.jpg'),
  squash: require('../../assets/recipes/squash.jpg'),
  strawberries: require('../../assets/recipes/strawberries.jpg'),
  sweetpotatoes: require('../../assets/recipes/sweetpotatoes.jpg'),
  tomatoes: require('../../assets/recipes/tomatoes.jpg'),
  turnips: require('../../assets/recipes/turnips.jpg'),
  zucchini: require('../../assets/recipes/zucchini.jpg'),
};

export function recipePhoto(crop: CropKey | string): ImageSourcePropType | null {
  return RECIPE_PHOTOS[crop as CropKey] ?? null;
}
