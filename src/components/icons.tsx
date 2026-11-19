// icons.tsx
// Drawn line icons for everything that isn't food: the tab bar, watering,
// photos, picks, the streak, Pro. Food gets its photo (cropPhotos.ts); a
// task or a button gets one of these, all in one style (24px grid, 1.8
// stroke, round ends) so they read as a set.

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
  | 'search';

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
