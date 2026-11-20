// icons.tsx
// Drawn line icons for everything that isn't food: the tab bar, watering,
// weather, plant problems, tools, Pro. Food gets its photo (cropPhotos.ts);
// everything else gets one of these, all in one style (24px grid, 1.8
// stroke, round ends) so they read as a set. The app shows no emoji as
// icons (decided 2026-11-20): content and engines may still carry an emoji
// as a key, and GlyphIcon turns it into the matching drawn icon.

import React from 'react';
import Svg, { Circle, G, Path, Rect } from 'react-native-svg';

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

const CLOUD = 'M7 18a4 4 0 0 1-.6-7.96A5.5 5.5 0 0 1 17 11.5a3.5 3.5 0 0 1 0 6.5z';
const LEAF = 'M5 19c0-8 6-13 14-14 0 8-5 14-14 14z';
const LEAF_VEIN = 'M5 19c3-4 6-7 10-9';

function Paths({ name }: { name: IconName }) {
  switch (name) {
    case 'home':
      return <Path d="M4 11l8-6 8 6v8a1 1 0 0 1-1 1h-4v-6H9v6H5a1 1 0 0 1-1-1z" />;
    case 'sprout':
      return (
        <>
          <Path d="M12 20v-8" />
          <Path d="M12 12c-.4-4-3-6.5-7-6.5 0 4 2.8 6.5 7 6.5z" />
          <Path d="M12 10c.4-3.4 2.8-5.5 6.5-5.5 0 3.4-2.6 5.5-6.5 5.5z" />
        </>
      );
    case 'calendar':
      return (
        <>
          <Rect x={4} y={5} width={16} height={15} rx={2} />
          <Path d="M4 10h16M9 3v4M15 3v4" />
        </>
      );
    case 'basket':
      return (
        <>
          <Path d="M3 10h18l-2 9a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1z" />
          <Path d="M7 10c0-3 2.2-5 5-5s5 2 5 5" />
        </>
      );
    case 'settings':
      return (
        <>
          <Circle cx={12} cy={12} r={3} />
          <Path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6l1.4 1.4M17 17l1.4 1.4M5.6 18.4L7 17M17 7l1.4-1.4" />
        </>
      );
    case 'can':
      // Shifted to sit centered: the spout reaches right.
      return (
        <G transform="translate(-1 -1)">
          <Path d="M5 11h10v7a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2z" />
          <Path d="M7 11c0-3 1.4-5 3-5s3 2 3 5" />
          <Path d="M15 14l4.5-4.5" />
          <Path d="M18 8l3 3" />
          <Path d="M21 14v1.5M18.5 16.5V18" />
        </G>
      );
    case 'rain':
      return (
        <>
          <Path d="M7 15a4 4 0 0 1-.6-7.96A5.5 5.5 0 0 1 17 8.5a3.5 3.5 0 0 1 0 6.5z" />
          <Path d="M8 18l-1 2M12 18l-1 2M16 18l-1 2" />
        </>
      );
    case 'camera':
      return (
        <>
          <Path d="M4 8h3l1.8-2.5h6.4L17 8h3a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z" />
          <Circle cx={12} cy={13} r={3.5} />
        </>
      );
    case 'mulch':
      return (
        <>
          <Path d="M3 19h18" />
          <Path d="M4 19c1.5-3.5 4.5-5.5 8-5.5s6.5 2 8 5.5" />
          <Path d="M12 13.5V10" />
          <Path d="M12 10c-.3-2.6-2.2-4.2-5-4.2 0 2.6 2 4.2 5 4.2z" />
          <Path d="M12 9c.3-2.2 2-3.6 4.4-3.6 0 2.2-1.8 3.6-4.4 3.6z" />
        </>
      );
    case 'flame':
      return (
        <Path d="M12 3c.8 3.2 5.5 5.3 5.5 10.5a5.5 5.5 0 0 1-11 0c0-2.7 1.5-4.4 2.6-5.4.2 2.1 1.2 3.4 2.6 3.4-.6-3.2-.3-5.8.3-8.5z" />
      );
    case 'lock':
      return (
        <>
          <Rect x={5} y={11} width={14} height={10} rx={2} />
          <Path d="M8 11V8a4 4 0 0 1 8 0v3" />
        </>
      );
    case 'heart':
      return (
        <G transform="translate(0 -1.6)">
          <Path d="M12 20s-7.5-4.6-7.5-10.2A4.2 4.2 0 0 1 12 7.3a4.2 4.2 0 0 1 7.5 2.5C19.5 15.4 12 20 12 20z" />
        </G>
      );
    case 'search':
      return (
        <>
          <Circle cx={11} cy={11} r={6} />
          <Path d="M15.5 15.5L20 20" />
        </>
      );
    case 'pin':
      return (
        <>
          <Path d="M12 21s-6-5.6-6-11a6 6 0 0 1 12 0c0 5.4-6 11-6 11z" />
          <Circle cx={12} cy={10} r={2.2} />
        </>
      );
    case 'sun':
      return (
        <>
          <Circle cx={12} cy={12} r={4} />
          <Path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4" />
        </>
      );
    case 'partSun':
      return (
        <>
          <Circle cx={9} cy={9} r={3} />
          <Path d="M9 3v1.2M3 9h1.2M4.8 4.8l.9.9M13.2 4.8l-.9.9" />
          <Path d="M8.5 20a3.5 3.5 0 0 1-.4-7 5 5 0 0 1 9.6 1.3A3 3 0 0 1 17.5 20z" />
        </>
      );
    case 'cloud':
      return <Path d={CLOUD} />;
    case 'storm':
      return (
        <>
          <Path d="M7 15a4 4 0 0 1-.6-7.96A5.5 5.5 0 0 1 17 8.5a3.5 3.5 0 0 1 0 6.5" />
          <Path d="M12.5 12l-2.5 4.5h3.5L11 21" />
        </>
      );
    case 'snow':
      return (
        <>
          <Path d="M7 15a4 4 0 0 1-.6-7.96A5.5 5.5 0 0 1 17 8.5a3.5 3.5 0 0 1 0 6.5z" />
          <Path d="M8 18.5h.01M12 18.5h.01M16 18.5h.01M10 21h.01M14 21h.01" strokeWidth={2.6} />
        </>
      );
    case 'fog':
      return <Path d="M4 8h16M6 12h12M4 16h16M8 20h8" />;
    case 'drop':
      return <Path d="M12 3.5s-6 6.6-6 10.5a6 6 0 0 0 12 0c0-3.9-6-10.5-6-10.5z" />;
    case 'thermometer':
      return (
        <>
          <Path d="M10 14.5V5a2 2 0 0 1 4 0v9.5a4 4 0 1 1-4 0z" />
          <Path d="M12 10v7" />
        </>
      );
    case 'sparkle':
      return (
        <>
          <Path d="M11 3l1.8 5.2L18 10l-5.2 1.8L11 17l-1.8-5.2L4 10l5.2-1.8z" />
          <Path d="M18.5 15v5M16 17.5h5" />
        </>
      );
    case 'check':
      return <Path d="M5 12.5l4.5 4.5L19 7.5" />;
    case 'close':
      return <Path d="M6 6l12 12M18 6L6 18" />;
    case 'plus':
      return <Path d="M12 5v14M5 12h14" />;
    case 'leaf':
      return (
        <>
          <Path d={LEAF} />
          <Path d={LEAF_VEIN} />
        </>
      );
    case 'carrot':
      return (
        <>
          <Path d="M15.5 8.5c-1.8-1.8-4.3-1.5-5.8 0L4 20l11.5-5.7c1.5-1.5 1.8-4 0-5.8z" />
          <Path d="M15.5 8.5L19 5M14.5 7l.5-3.5M17 9.5l3.5-.5" />
          <Path d="M9 13l1.5 1.5M7 16.5l1 1" />
        </>
      );
    case 'berry':
      return (
        <>
          <Path d="M12 8.5c-3.8 0-6 2-6 4.8 0 3.9 3.5 7.2 6 7.2s6-3.3 6-7.2c0-2.8-2.2-4.8-6-4.8z" />
          <Path d="M8.5 6.5L12 8.5l3.5-2M12 8.5V4" />
          <Path d="M10 13h.01M14 13h.01M12 16h.01" strokeWidth={2.4} />
        </>
      );
    case 'tree':
      return (
        <>
          <Circle cx={12} cy={9.5} r={6} />
          <Path d="M12 15.5V21M9 21h6M12 13l-2-2M12 12l2.5-2.5" />
        </>
      );
    case 'flower':
      return (
        <>
          <Circle cx={12} cy={8.5} r={2} />
          <Path d="M12 6.5c-1-3 2-3 1.5-.3M14 8.5c3-1 3 2 .3 1.5M12 10.5c1 3-2 3-1.5.3M10 8.5c-3 1-3-2-.3-1.5" />
          <Path d="M12 10.5V21" />
          <Path d="M12 17c-2.5 0-4-1.2-4.5-3 2.5 0 4 1.2 4.5 3zM12 15.5c2 0 3.5-1 4-2.5-2 0-3.5 1-4 2.5z" />
        </>
      );
    case 'bug':
      return (
        <>
          <Path d="M12 8.5a4 4 0 0 1 4 4V15a4 4 0 0 1-8 0v-2.5a4 4 0 0 1 4-4z" />
          <Path d="M10 8.8a2 2 0 0 1 4 0" />
          <Path d="M12 11v8M8 13H5M8 16.5H5.5M16 13h3M16 16.5h2.5M10.5 7L9 5M13.5 7L15 5" />
        </>
      );
    case 'wilt':
      return (
        <>
          <Path d="M7 21c0-5.5 1.8-9.5 6-11.5" />
          <Circle cx={15.5} cy={12} r={2.6} />
          <Path d="M8.2 16.5c-2.2 0-3.7-1.1-4.2-2.8 2.2 0 3.7 1 4.2 2.8z" />
        </>
      );
    case 'holes':
      return (
        <>
          <Path d={LEAF} />
          <Circle cx={10.5} cy={13} r={1.3} />
          <Circle cx={14.5} cy={9} r={1.1} />
        </>
      );
    case 'spots':
      return (
        <>
          <Path d={LEAF} />
          <Path d="M9.5 14h.01M13 11.5h.01M15.5 8.5h.01M11 16.5h.01" strokeWidth={2.6} />
        </>
      );
    case 'curl':
      return (
        <>
          <Path d="M5 19c0-7 4.5-12 11.5-13.5 1.5 3.5-.5 7.5-3.5 8.5-2 .7-3.3-.6-2.5-2 .7-1.2 2.3-1 2.8 0" />
          <Path d="M5 19c2-2.5 3.5-4 5.5-5.5" />
        </>
      );
    case 'slow':
      return (
        <>
          <Path d="M5 17.5a6.5 6.5 0 0 1 13 0z" />
          <Path d="M8.5 14l1.5-2.5h3l1.5 2.5" />
          <Path d="M18 17.5h1.5a2 2 0 0 0 2-2V14a1.8 1.8 0 0 0-3.4-.8M6.5 17.5V20M16.5 17.5V20M3 15.5l2 1" />
        </>
      );
    case 'scissors':
      return (
        <>
          <Circle cx={6} cy={7} r={2.5} />
          <Circle cx={6} cy={17} r={2.5} />
          <Path d="M8.2 8.3L20 17M8.2 15.7L20 7" />
        </>
      );
    case 'shovel':
      return (
        <>
          <Path d="M10.5 13.5l8-8M16.5 3.5l4 4" />
          <Path d="M7.5 11.5l5 5-2.8 2.8a3 3 0 0 1-4.2 0l-.8-.8a3 3 0 0 1 0-4.2z" />
        </>
      );
    case 'bee':
      return (
        <>
          <Path d="M12 9.5c3 0 5 2.4 5 5.3S15 20 12 20s-5-2.3-5.0-5.2S9 9.5 12 9.5z" />
          <Path d="M7.3 13.5h9.4M7.6 16.8h8.8" />
          <Path d="M10.3 10C8.5 7.2 6.2 6.6 5.2 7.6s.3 3.6 3.6 3.6M13.7 10c1.8-2.8 4.1-3.4 5.1-2.4s-.3 3.6-3.6 3.6" />
        </>
      );
    case 'eye':
      return (
        <>
          <Path d="M2.5 12s3.5-6.5 9.5-6.5S21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z" />
          <Circle cx={12} cy={12} r={3} />
        </>
      );
    case 'flask':
      return (
        <>
          <Path d="M9 3h6M10 3v6l-5 9a2 2 0 0 0 1.8 3h10.4a2 2 0 0 0 1.8-3l-5-9V3" />
          <Path d="M7.2 15h9.6" />
        </>
      );
    case 'timer':
      return (
        <>
          <Circle cx={12} cy={13.5} r={7} />
          <Path d="M12 13.5V10M10 2.5h4M12 2.5v4" />
        </>
      );
    case 'bulb':
      return (
        <>
          <Path d="M9 18h6M10 21h4" />
          <Path d="M8.5 14.5a6 6 0 1 1 7 0c-.8.6-1.5 1.5-1.5 2.5h-4c0-1-.7-1.9-1.5-2.5z" />
        </>
      );
    case 'snowflake':
      return (
        <Path d="M12 3v18M4.2 7.5l15.6 9M4.2 16.5l15.6-9M9.5 4.5L12 7l2.5-2.5M9.5 19.5L12 17l2.5 2.5M4.3 11l3.4 1-1 3.3M19.7 13l-3.4-1 1-3.3" />
      );
    case 'pot':
      return (
        <>
          <Path d="M6 12.5h12l-1.4 7.6a1 1 0 0 1-1 .9H8.4a1 1 0 0 1-1-.9z" />
          <Path d="M12 12.5V8.5" />
          <Path d="M12 8.5c-.3-2.6-2.1-4.2-4.8-4.2 0 2.6 2.1 4.2 4.8 4.2zM12 7.5c.3-2.1 1.9-3.4 4.2-3.4 0 2.1-1.7 3.4-4.2 3.4z" />
        </>
      );
    case 'tray':
      return (
        <>
          <Rect x={3} y={12} width={18} height={7} rx={1.5} />
          <Path d="M9 12v7M15 12v7" />
          <Path d="M6 12V9.5M12 12V9.5M18 12V9.5" />
          <Path d="M6 9.5c-.2-1.5-1.2-2.4-2.6-2.4 0 1.5 1.1 2.4 2.6 2.4zM12 9.5c-.2-1.5-1.2-2.4-2.6-2.4 0 1.5 1.1 2.4 2.6 2.4zM18 9.5c-.2-1.5-1.2-2.4-2.6-2.4 0 1.5 1.1 2.4 2.6 2.4z" />
        </>
      );
    case 'book':
      return (
        <Path d="M3.5 5.5A1.5 1.5 0 0 1 5 4h6v16H5a1.5 1.5 0 0 1-1.5-1.5zM20.5 5.5A1.5 1.5 0 0 0 19 4h-6v16h6a1.5 1.5 0 0 0 1.5-1.5z" />
      );
    case 'star':
      return <Path d="M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8-4.3-4.1 5.9-.9z" />;
    case 'ruler':
      return (
        <>
          <Path d="M3.5 16.5l13-13 4 4-13 13z" />
          <Path d="M7 13l1.5 1.5M10 10l1.5 1.5M13 7l1.5 1.5" />
        </>
      );
    case 'offline':
      return (
        <>
          <Path d={CLOUD} />
          <Path d="M4 4l16 16" />
        </>
      );
    case 'glove':
      return (
        <Path d="M8 13.5V7a1.5 1.5 0 0 1 3 0v4M11 10.5V5.5a1.5 1.5 0 0 1 3 0v5M14 10.5v-4a1.5 1.5 0 0 1 3 0V14a6.5 6.5 0 0 1-6.5 6.5h-.3a5.5 5.5 0 0 1-4.3-2.1L3.8 15.6a1.6 1.6 0 0 1 2.4-2.1L8 15" />
      );
    case 'stake':
      return (
        <>
          <Path d="M12 3v18" />
          <Path d="M12 7c-2.5 0-4 1.3-4.5 3.3 2.5 0 4-1.2 4.5-3.3zM12 12c2.5 0 4 1.3 4.5 3.3-2.5 0-4-1.2-4.5-3.3z" />
          <Path d="M10.5 5.5l3 1M10.5 10.5l3 1M10.5 15.5l3 1" />
        </>
      );
    case 'hose':
      return (
        <>
          <Path d="M3 20c0-4 2.5-6 6-6h3a3 3 0 0 0 0-6H9" />
          <Path d="M9 6h-2v4h2zM7 8H4.5" />
          <Path d="M17 13.5v1.5M19.5 15v1.5M17 17.5V19" />
        </>
      );
  }
}

export function LineIcon({
  name,
  size = 22,
  color,
  strokeWidth = 1.8,
}: {
  name: IconName;
  size?: number;
  color: string;
  strokeWidth?: number;
}) {
  return (
    <Svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke={color}
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <Paths name={name} />
    </Svg>
  );
}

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

/** An emoji icon key drawn as its line icon. */
export function GlyphIcon({ glyph, size = 22, color }: { glyph: string; size?: number; color: string }) {
  return <LineIcon name={iconForGlyph(glyph)} size={size} color={color} />;
}
