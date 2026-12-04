// theme.ts
// Design tokens. Import these instead of hardcoding hexes.
//
// 2026-11: the "Warm and bold" reskin (direction D on the brand canvas).
// Token NAMES are unchanged so every screen keeps working as is; only the
// values moved: deep verdigris green, cream, mustard, blush and pea, with
// DM Serif Display headlines and DM Sans for everything else. "pine" is
// still the name for the primary dark green, now verdigris.

export const colors = {
  paper: '#F6EBDD', // app background (cream)
  card: '#FFF8EF', // raised surfaces
  pine: '#1D6B57', // primary / dark card (verdigris)
  pineDeep: '#6E7F2E', // "prune" calendar-dot color (olive, so it reads apart from verdigris "tend")
  mossGreen: '#1D6B57', // accent, selection borders
  mustard: '#F1B13B', // "watering day" highlight, CTAs on green
  clay: '#B4532A', // act-soon severity
  seedBrown: '#8B5E34', // "collect seeds" calendar-dot color
  seedBrownBg: '#EEDCC6', // "likely seed collection window" calendar highlight
  iconCream: '#F7EFD9', // app icon + splash background — matches the real app icon art
  ink: '#2A1810', // body text
  inkSoft: '#6B4A38', // secondary text
  line: '#EAD7C2', // borders, dividers
  selectedBg: '#DCEDE5', // selected chip/pill fill
  disabled: '#CDBBA8', // disabled button fill

  onPine: '#F6EBDD', // text on pine
  pineTag: '#D3E8DE', // eyebrow text on pine
  pineFoot: '#D3E8DE', // caption text on pine

  sevSoonBg: '#F8DCCB', // blush tint
  sevFyiBg: '#F9E3B4', // mustard tint
  sevFyiText: '#6E4A0E',
  sevLowBg: '#E6EFC8', // pea tint

  seasonTrack: '#EAD7C2', // season-progress bar background (My Garden crop cards)

  blush: '#F3C9B5',
  pea: '#BFD67E',
  peaInk: '#3D4A1E', // text on pea
} as const;

export const fonts = {
  heading: 'DMSerifDisplay_400Regular',
  body: 'DMSans_400Regular',
  bodyMedium: 'DMSans_500Medium',
  bodySemiBold: 'DMSans_600SemiBold',
  bodyBold: 'DMSans_700Bold',
  // Eyebrows and small numbers used a monospace face; the new look sets
  // them in DM Sans (callers already add the uppercase + letter-spacing).
  mono: 'DMSans_600SemiBold',
  monoSemiBold: 'DMSans_700Bold',
} as const;

export const radius = {
  sm: 12,
  md: 14,
  lg: 18,
  xl: 22,
  pill: 999,
} as const;

// Spacing. One scale, and each step means something (user's note 2026-12-04:
// spacing should follow a formula and carry across every page):
//   4   lines that belong together: a title and its subtitle
//   8   a heading and the thing it introduces; pills in a row
//   12  between separate things: cards, bubbles, buttons, an icon and its text
//   16  inside a card, and the page's side and top edges
//   24  a new section starts, or the page header ends
// spacingScale.test.ts fails on anything off this scale.
export const space = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  xxl: 32,
} as const;

/** Every scrolling page's content: same edges, and 12 between its blocks. */
export const page = {
  paddingHorizontal: space.lg,
  paddingTop: space.lg,
  paddingBottom: space.xl,
  gap: space.md,
} as const;

/** A section heading inside `page`. With the page's own 12 gap, this makes
 * 24 above the heading and 8 below it. */
export const sectionHeading = { marginTop: space.md, marginBottom: -space.xs } as const;
