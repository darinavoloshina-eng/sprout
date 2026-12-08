// iconGlyphs.ts
// The names of the app's drawn line icons, and which one stands in for an
// emoji that content or an engine still carries as an icon key. Kept apart
// from components/icons.tsx (which draws them) so plain code with no
// React Native, like the weekly email, can use the same mapping.

export type IconName =
  | 'home'
  | 'sprout'
  | 'calendar'
  | 'basket'
  | 'settings'
  | 'can'
  | 'rain'
  | 'camera'
  | 'mulch'
  | 'flame'
  | 'lock'
  | 'heart'
  | 'search'
  | 'pin'
  | 'sun'
  | 'partSun'
  | 'cloud'
  | 'storm'
  | 'snow'
  | 'fog'
  | 'drop'
  | 'thermometer'
  | 'sparkle'
  | 'check'
  | 'close'
  | 'plus'
  | 'leaf'
  | 'carrot'
  | 'berry'
  | 'tree'
  | 'flower'
  | 'bug'
  | 'wilt'
  | 'holes'
  | 'spots'
  | 'curl'
  | 'slow'
  | 'scissors'
  | 'shovel'
  | 'bee'
  | 'eye'
  | 'flask'
  | 'timer'
  | 'bulb'
  | 'snowflake'
  | 'pot'
  | 'tray'
  | 'book'
  | 'star'
  | 'ruler'
  | 'offline'
  | 'glove'
  | 'stake'
  | 'hose';

/** The drawn icon for an emoji that content or an engine still uses as an
 * icon key. Anything unknown falls back to the sprout, never an emoji. */
const GLYPH: Record<string, IconName> = {
  '💧': 'can',
  '🌱': 'sprout',
  '🥬': 'basket',
  '🧺': 'basket',
  '🥶': 'snowflake',
  '❄️': 'snowflake',
  '❄': 'snowflake',
  '🧊': 'snowflake',
  '🍂': 'leaf',
  '🍃': 'leaf',
  '🥀': 'wilt',
  '🌿': 'curl',
  '🔸': 'spots',
  '🐛': 'bug',
  '🕳️': 'holes',
  '🕳': 'holes',
  '🐢': 'slow',
  '🐝': 'bee',
  '✂️': 'scissors',
  '✂': 'scissors',
  '🧪': 'flask',
  '⛏️': 'shovel',
  '⛏': 'shovel',
  '🪵': 'stake',
  '👀': 'eye',
  '🌼': 'flower',
  '🌻': 'flower',
  '⏲️': 'timer',
  '⏲': 'timer',
  '💡': 'bulb',
  '🔥': 'flame',
  '🪴': 'pot',
  '📖': 'book',
  '📚': 'book',
  '🌟': 'star',
  '✨': 'sparkle',
  '🎉': 'sparkle',
  '📍': 'pin',
  '☀️': 'sun',
  '☀': 'sun',
  '🌤️': 'partSun',
  '🌤': 'partSun',
  '⛅': 'partSun',
  '☁️': 'cloud',
  '☁': 'cloud',
  '🌧️': 'rain',
  '🌧': 'rain',
  '🌦️': 'rain',
  '🌦': 'rain',
  '⛈️': 'storm',
  '⛈': 'storm',
  '🌨️': 'snow',
  '🌨': 'snow',
  '🌫️': 'fog',
  '🌫': 'fog',
  '🌡️': 'thermometer',
  '🌡': 'thermometer',
  '📐': 'ruler',
  '📡': 'offline',
  '🧤': 'glove',
  '🔒': 'lock',
  '🔎': 'search',
  '🔍': 'search',
  '🚿': 'hose',
  '🪣': 'can',
  '🥕': 'carrot',
  '🍓': 'berry',
  '🌳': 'tree',
  '🍅': 'flower',
};

export function iconForGlyph(glyph: string): IconName {
  return GLYPH[glyph] ?? GLYPH[glyph.replace(/️/g, '')] ?? 'sprout';
}
