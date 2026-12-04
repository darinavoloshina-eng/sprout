// ui.tsx
// Small shared primitives. The scaffold repeated the same chip/pill/button
// StyleSheet in every screen, which is how three screens quietly drift apart.

import React from 'react';
import {
  ActivityIndicator,
  Image,
  InputAccessoryView,
  Keyboard,
  Platform,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  ViewStyle,
} from 'react-native';
import { colors, fonts, radius, space } from '../theme';
import { CropKey } from '../engines/scheduleEngine';
import { CROP_BADGE } from '../cropMeta';
import { cropPhoto } from '../cropPhotos';
import { GlyphIcon, IconName, LineIcon } from './icons';

/** A crop's visual identity, wherever it's more than decorative (grids,
 * cards, pickers). Every food crop shows its close-up photo in a circle
 * (see cropPhotos.ts). Anything without a photo (hidden flowers,
 * "Something else") falls back to its emoji, or, for the few with no real
 * emoji of their own (see CROP_BADGE in cropMeta.ts), a colored two-letter
 * monogram. The circle is the same size the monogram badge always was, so
 * swapping an emoji for a photo doesn't shift a layout. */
export function CropIcon({ crop, size = 22 }: { crop: CropKey | string; size?: number }) {
  const photo = cropPhoto(crop);
  const d = Math.round(size * 1.3);
  if (photo) {
    return (
      <Image
        source={photo}
        style={{ width: d, height: d, borderRadius: d / 2, backgroundColor: colors.line }}
        accessibilityIgnoresInvertColors
      />
    );
  }
  const badge = CROP_BADGE[crop as CropKey];
  if (!badge) {
    return <IconCircle name="sprout" size={d} bg={colors.selectedBg} color={colors.pine} />;
  }
  return (
    <View
      style={[
        styles.cropBadge,
        { width: d, height: d, borderRadius: d / 2, backgroundColor: badge.color },
      ]}
    >
      <Text style={[styles.cropBadgeText, { fontSize: size * 0.4 }]}>{badge.letters}</Text>
    </View>
  );
}

export type TabKey = 'home' | 'garden' | 'calendar' | 'log' | 'settings';

const TABS: { key: TabKey; icon: IconName; label: string }[] = [
  { key: 'home', icon: 'home', label: 'Home' },
  { key: 'garden', icon: 'sprout', label: 'My Garden' },
  { key: 'calendar', icon: 'calendar', label: 'Calendar' },
  { key: 'log', icon: 'basket', label: 'Harvest' },
  { key: 'settings', icon: 'settings', label: 'Settings' },
];

export function TabBar({
  active,
  onPress,
}: {
  active: TabKey;
  onPress?: (tab: TabKey) => void;
}) {
  return (
    <View style={styles.tabBar}>
      {TABS.map((tab) => {
        const selected = tab.key === active;
        return (
          <TouchableOpacity
            key={tab.key}
            style={styles.tabItem}
            onPress={() => onPress?.(tab.key)}
            accessibilityRole="button"
            accessibilityState={{ selected }}
          >
            <LineIcon name={tab.icon} size={22} color={selected ? colors.pine : colors.inkSoft} />
            <Text style={selected ? styles.tabLabelActive : styles.tabLabel} numberOfLines={1} maxFontSizeMultiplier={1.1}>{tab.label}</Text>
          </TouchableOpacity>
        );
      })}
      {/* Paints the home-indicator strip below the bar the bar's own color,
          so the menu reads as sitting at the very bottom of the screen
          (TestFlight note 2026-11-20: a tan band showed under it). The
          strip is the root SafeAreaView's padding, which this overflows
          into. */}
      <View style={styles.tabBarFoot} pointerEvents="none" />
    </View>
  );
}

export function SectionLabel({ children }: { children: React.ReactNode }) {
  return <Text style={styles.sectionLabel}>{children}</Text>;
}

/** A round tile holding a drawn icon: an IconName, or an emoji icon key
 * from content (turned into its drawn icon, never shown as an emoji). */
export function IconCircle({
  name,
  glyph,
  size = 42,
  bg = colors.selectedBg,
  color = colors.pine,
}: {
  name?: IconName;
  glyph?: string;
  size?: number;
  bg?: string;
  color?: string;
}) {
  const icon = Math.round(size * 0.52);
  return (
    <View style={[styles.iconCircle, { width: size, height: size, borderRadius: size / 2, backgroundColor: bg }]}>
      {name ? <LineIcon name={name} size={icon} color={color} /> : <GlyphIcon glyph={glyph ?? ''} size={icon} color={color} />}
    </View>
  );
}

/** The screen title block every screen shares (D direction): a back link,
 * a small green eyebrow, a big serif title and a short line under it. */
export function ScreenHeader({
  eyebrow,
  title,
  sub,
  onBack,
  backLabel = 'Back',
  right,
  beforeSection,
}: {
  eyebrow?: string;
  title: string;
  sub?: string;
  onBack?: () => void;
  backLabel?: string;
  right?: React.ReactNode;
  /** The next thing on the page is a section heading. */
  beforeSection?: boolean;
}) {
  return (
    <View style={[styles.header, !onBack && styles.headerTab, beforeSection && styles.headerBeforeSection]}>
      {onBack ? (
        <TouchableOpacity onPress={onBack} accessibilityRole="button" hitSlop={10} style={styles.backWrap}>
          <Text style={styles.back}>‹ {backLabel}</Text>
        </TouchableOpacity>
      ) : null}
      <View style={styles.headerRow}>
        <View style={{ flex: 1, minWidth: 0 }}>
          {eyebrow ? <Text style={styles.eyebrow}>{eyebrow}</Text> : null}
          <Text style={styles.title}>{title}</Text>
        </View>
        {right}
      </View>
      {sub ? <Text style={styles.sub}>{sub}</Text> : null}
    </View>
  );
}

/** Pass as a TextInput's inputAccessoryViewID, and render <KeyboardDoneBar />
 * once on the screen, to get a Done button above the iOS keyboard (a
 * multiline note box has no return key that closes it). */
export const KEYBOARD_DONE_ID = 'gw-keyboard-done';

export function KeyboardDoneBar() {
  if (Platform.OS !== 'ios') return null;
  return (
    <InputAccessoryView nativeID={KEYBOARD_DONE_ID}>
      <View style={styles.doneBar}>
        <TouchableOpacity onPress={() => Keyboard.dismiss()} accessibilityRole="button" hitSlop={10}>
          <Text style={styles.doneBarText}>Done</Text>
        </TouchableOpacity>
      </View>
    </InputAccessoryView>
  );
}

/** "Nov 20" (or "Nov 20, 2025" from another year): the small date on a note. */
export function noteDateLabel(dateISO: string): string {
  const d = new Date(dateISO);
  if (isNaN(d.getTime())) return '';
  const sameYear = d.getFullYear() === new Date().getFullYear();
  return d.toLocaleDateString(undefined, sameYear ? { month: 'short', day: 'numeric' } : { month: 'short', day: 'numeric', year: 'numeric' });
}

type PillVariant = 'pine' | 'dark' | 'outline' | 'mustard' | 'cream';

/** The rounded buttons from the designs: filled green, filled dark, an
 * outline, mustard on green, or cream on green. */
export function PillButton({
  label,
  onPress,
  variant = 'pine',
  icon,
  disabled,
  busy,
  small,
  style,
  accessibilityLabel,
}: {
  label: string;
  onPress: () => void;
  variant?: PillVariant;
  icon?: IconName;
  disabled?: boolean;
  busy?: boolean;
  small?: boolean;
  style?: ViewStyle;
  accessibilityLabel?: string;
}) {
  const v = PILL[variant];
  const off = disabled || busy;
  return (
    <TouchableOpacity
      style={[
        styles.pillButton,
        small && styles.pillButtonSmall,
        { backgroundColor: v.bg, borderColor: v.border },
        off && styles.pillButtonOff,
        style,
      ]}
      onPress={onPress}
      disabled={off}
      accessibilityRole="button"
      accessibilityState={{ disabled: !!off }}
      accessibilityLabel={accessibilityLabel ?? label}
    >
      {busy ? (
        <ActivityIndicator color={v.text} />
      ) : (
        <>
          {icon ? <LineIcon name={icon} size={small ? 16 : 19} color={v.text} /> : null}
          <Text
            style={[styles.pillButtonText, small && styles.pillButtonTextSmall, { color: v.text }]}
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.8}
          >
            {label}
          </Text>
        </>
      )}
    </TouchableOpacity>
  );
}

const PILL: Record<PillVariant, { bg: string; border: string; text: string }> = {
  pine: { bg: colors.pine, border: colors.pine, text: colors.onPine },
  dark: { bg: colors.ink, border: colors.ink, text: colors.onPine },
  outline: { bg: 'transparent', border: colors.ink, text: colors.ink },
  mustard: { bg: colors.mustard, border: colors.mustard, text: colors.ink },
  cream: { bg: colors.onPine, border: colors.onPine, text: colors.pine },
};

export function Chip({
  label,
  icon,
  selected,
  onPress,
}: {
  label: string;
  icon?: string;
  selected: boolean;
  onPress: () => void;
}) {
  return (
    <TouchableOpacity
      style={[styles.chip, selected && styles.chipSelected]}
      onPress={onPress}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: selected }}
      accessibilityLabel={label}
    >
      {icon ? (
        <View style={{ marginBottom: space.xs }}>
          <GlyphIcon glyph={icon} size={20} color={colors.pine} />
        </View>
      ) : null}
      <Text style={styles.chipLabel}>{label}</Text>
    </TouchableOpacity>
  );
}

export function Pill({
  label,
  selected,
  onPress,
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
}) {
  return (
    <TouchableOpacity
      style={[styles.pill, selected && styles.pillSelected]}
      onPress={onPress}
      accessibilityRole="radio"
      accessibilityState={{ selected }}
      accessibilityLabel={label}
    >
      <Text style={selected ? styles.pillTextSelected : styles.pillText}>{label}</Text>
    </TouchableOpacity>
  );
}

/** A tappable choice: a cream card with a photo (for a crop) or a drawn
 * icon in a circle, a label, an optional line under it, and a chevron. */
export function OptionRow({
  icon,
  iconName,
  crop,
  label,
  description,
  selected,
  onPress,
}: {
  /** An emoji icon key from content; drawn as its line icon. */
  icon?: string;
  iconName?: IconName;
  crop?: CropKey | string;
  label: string;
  description?: string;
  selected?: boolean;
  onPress: () => void;
}) {
  return (
    <TouchableOpacity
      style={[styles.option, selected && styles.optionSelected]}
      onPress={onPress}
      accessibilityRole="radio"
      accessibilityState={{ selected: !!selected }}
      accessibilityLabel={label}
    >
      {crop ? (
        <CropIcon crop={crop} size={32} />
      ) : iconName || icon ? (
        <IconCircle name={iconName} glyph={icon} size={42} />
      ) : null}
      <View style={styles.optionText}>
        <Text style={styles.optionLabel}>{label}</Text>
        {description ? <Text style={styles.optionDescription}>{description}</Text> : null}
      </View>
      {selected ? (
        <IconCircle name="check" size={26} bg={colors.pine} color={colors.onPine} />
      ) : (
        <Text style={styles.optionChevron}>›</Text>
      )}
    </TouchableOpacity>
  );
}

export function PrimaryButton({
  label,
  onPress,
  disabled,
  busy,
  style,
}: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  busy?: boolean;
  style?: ViewStyle;
}) {
  return <PillButton label={label} onPress={onPress} disabled={disabled} busy={busy} style={style} />;
}

export function Row({ children }: { children: React.ReactNode }) {
  return <View style={styles.row}>{children}</View>;
}

const styles = StyleSheet.create({
  sectionLabel: {
    fontFamily: fonts.bodyBold,
    fontSize: 12,
    color: colors.inkSoft,
    marginTop: space.xl,
    marginBottom: space.sm,
    textTransform: 'uppercase',
    letterSpacing: 0.7,
  },
  row: { flexDirection: 'row', flexWrap: 'wrap' },
  iconCircle: { alignItems: 'center', justifyContent: 'center', flex: 0 },
  doneBar: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    paddingHorizontal: 18,
    paddingVertical: 10,
    backgroundColor: colors.card,
    borderTopWidth: 1,
    borderTopColor: colors.line,
  },
  doneBarText: { fontFamily: fonts.bodyBold, fontSize: 16, color: colors.pine },
  // 24 to whatever follows, counting the page's own 12 gap. A section
  // heading brings its own space, so the header adds none before one.
  header: { marginBottom: space.md },
  // A tab page has no Back link above its title, so the title starts 32 down
  // instead of crowding the top (TestFlight note 2026-12-04). Calendar's
  // month matches it.
  headerTab: { marginTop: space.lg },
  headerBeforeSection: { marginBottom: 0 },
  backWrap: { alignSelf: 'flex-start', marginBottom: space.md },
  back: { fontFamily: fonts.bodyBold, fontSize: 14, lineHeight: 20, color: colors.pine },
  headerRow: { flexDirection: 'row', alignItems: 'flex-end', gap: space.md },
  // Same size and slot as the Back link, so titles line up on every screen.
  eyebrow: { fontFamily: fonts.bodyBold, fontSize: 14, lineHeight: 20, color: colors.pine, marginBottom: space.xs },
  // Same size as the Calendar month title, so page titles match (TestFlight 2026-11-21).
  title: { fontFamily: fonts.heading, fontSize: 32, lineHeight: 36, color: colors.ink },
  sub: { fontFamily: fonts.body, fontSize: 15, lineHeight: 22, color: colors.inkSoft, marginTop: 8 },
  pillButton: {
    minHeight: 54,
    borderRadius: radius.pill,
    borderWidth: 2.5,
    paddingHorizontal: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  pillButtonSmall: { minHeight: 40, paddingHorizontal: 16, borderWidth: 2 },
  pillButtonOff: { opacity: 0.45 },
  pillButtonText: { flexShrink: 1, fontFamily: fonts.bodyBold, fontSize: 15.5 },
  pillButtonTextSmall: { fontSize: 13.5 },
  chip: {
    backgroundColor: colors.card,
    borderWidth: 2,
    borderColor: colors.card,
    borderRadius: radius.lg,
    paddingVertical: space.md,
    paddingHorizontal: space.lg,
    marginRight: space.sm,
    marginBottom: space.sm,
    alignItems: 'center',
    minWidth: 96,
  },
  chipSelected: { borderColor: colors.pine, backgroundColor: colors.selectedBg },
  chipLabel: { fontFamily: fonts.bodySemiBold, fontSize: 13, color: colors.ink },
  pill: {
    backgroundColor: 'transparent',
    borderWidth: 2,
    borderColor: colors.ink,
    borderRadius: radius.pill,
    paddingVertical: 8,
    paddingHorizontal: 16,
    marginRight: space.sm,
    marginBottom: space.sm,
  },
  pillSelected: { backgroundColor: colors.pine, borderColor: colors.pine },
  pillText: { fontFamily: fonts.bodyBold, fontSize: 13, color: colors.ink },
  pillTextSelected: { fontFamily: fonts.bodyBold, fontSize: 13, color: colors.onPine },
  option: {
    backgroundColor: colors.card,
    borderWidth: 2,
    borderColor: colors.card,
    borderRadius: 20,
    paddingVertical: 12,
    paddingHorizontal: 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 62,
  },
  optionSelected: { borderColor: colors.pine, backgroundColor: colors.selectedBg },
  optionText: { flex: 1, minWidth: 0 },
  optionLabel: { fontFamily: fonts.bodyBold, fontSize: 15, color: colors.ink },
  optionDescription: { fontFamily: fonts.body, fontSize: 13, lineHeight: 18, color: colors.inkSoft, marginTop: 4 },
  optionChevron: { fontFamily: fonts.body, fontSize: 22, color: colors.inkSoft },
  tabBar: {
    flexDirection: 'row',
    backgroundColor: colors.card,
    borderTopWidth: 1,
    borderTopColor: colors.line,
    paddingTop: 9,
    paddingHorizontal: 6,
    paddingBottom: 4,
  },
  tabBarFoot: { position: 'absolute', bottom: -80, left: 0, right: 0, height: 80, backgroundColor: colors.card },
  tabItem: { flex: 1, alignItems: 'center', gap: 4 },
  tabLabel: { fontFamily: fonts.bodySemiBold, fontSize: 10, color: colors.inkSoft },
  tabLabelActive: { fontFamily: fonts.bodyBold, fontSize: 10, color: colors.pine },
  cropBadge: { alignItems: 'center', justifyContent: 'center' },
  cropBadgeText: { fontFamily: fonts.monoSemiBold, color: colors.onPine, letterSpacing: 0.3 },
});
