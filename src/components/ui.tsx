// ui.tsx
// Small shared primitives. The scaffold repeated the same chip/pill/button
// StyleSheet in every screen, which is how three screens quietly drift apart.

import React from 'react';
import {
  ActivityIndicator,
  Image,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  ViewStyle,
} from 'react-native';
import { colors, fonts, radius, space } from '../theme';
import { CropKey } from '../engines/scheduleEngine';
import { CROP_BADGE, cropIcon } from '../cropMeta';
import { cropPhoto } from '../cropPhotos';
import { IconName, LineIcon } from './icons';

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
    return <Text style={{ fontSize: size }}>{cropIcon(crop)}</Text>;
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
            <Text style={selected ? styles.tabLabelActive : styles.tabLabel}>{tab.label}</Text>
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

export function SectionLabel({ children }: { children: React.ReactNode }) {
  return <Text style={styles.sectionLabel}>{children}</Text>;
}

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
      {icon ? <Text style={styles.chipIcon}>{icon}</Text> : null}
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

export function OptionRow({
  icon,
  label,
  description,
  selected,
  onPress,
}: {
  icon?: string;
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
      {icon ? <Text style={styles.optionIcon}>{icon}</Text> : null}
      <View style={styles.optionText}>
        <Text style={styles.optionLabel}>{label}</Text>
        {description ? <Text style={styles.optionDescription}>{description}</Text> : null}
      </View>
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
  return (
    <TouchableOpacity
      style={[styles.button, (disabled || busy) && styles.buttonDisabled, style]}
      onPress={onPress}
      disabled={disabled || busy}
      accessibilityRole="button"
      accessibilityState={{ disabled: !!(disabled || busy) }}
    >
      {busy ? (
        <ActivityIndicator color={colors.onPine} />
      ) : (
        <Text style={styles.buttonText}>{label}</Text>
      )}
    </TouchableOpacity>
  );
}

export function Row({ children }: { children: React.ReactNode }) {
  return <View style={styles.row}>{children}</View>;
}

const styles = StyleSheet.create({
  sectionLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.inkSoft,
    marginTop: space.xl,
    marginBottom: space.sm,
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  row: { flexDirection: 'row', flexWrap: 'wrap' },
  chip: {
    backgroundColor: colors.card,
    borderWidth: 1.5,
    borderColor: colors.line,
    borderRadius: radius.lg,
    paddingVertical: space.md,
    paddingHorizontal: space.lg,
    marginRight: space.sm,
    marginBottom: space.sm,
    alignItems: 'center',
    minWidth: 96,
  },
  chipSelected: { borderColor: colors.mossGreen, backgroundColor: colors.selectedBg },
  chipIcon: { fontSize: 20, marginBottom: space.xs },
  chipLabel: { fontSize: 13, fontWeight: '600', color: colors.ink },
  pill: {
    backgroundColor: colors.card,
    borderWidth: 1.5,
    borderColor: colors.line,
    borderRadius: radius.pill,
    paddingVertical: 7,
    paddingHorizontal: 14,
    marginRight: space.sm,
    marginBottom: space.sm,
  },
  pillSelected: { backgroundColor: colors.pine, borderColor: colors.pine },
  pillText: { fontSize: 13, fontWeight: '600', color: colors.ink },
  pillTextSelected: { fontSize: 13, fontWeight: '600', color: colors.onPine },
  option: {
    backgroundColor: colors.card,
    borderWidth: 1.5,
    borderColor: colors.line,
    borderRadius: radius.lg,
    padding: space.lg,
    marginBottom: space.sm,
    flexDirection: 'row',
    alignItems: 'center',
  },
  optionSelected: { borderColor: colors.mossGreen, backgroundColor: colors.selectedBg },
  optionIcon: { fontSize: 20, marginRight: space.md },
  optionText: { flex: 1 },
  optionLabel: { fontSize: 14, fontWeight: '600', color: colors.ink },
  optionDescription: { fontSize: 12, color: colors.inkSoft, marginTop: 2 },
  button: {
    backgroundColor: colors.pine,
    borderRadius: radius.xl,
    padding: space.lg,
    alignItems: 'center',
  },
  buttonDisabled: { backgroundColor: colors.disabled },
  buttonText: { color: colors.onPine, fontWeight: '700', fontSize: 15 },
  tabBar: {
    flexDirection: 'row',
    backgroundColor: colors.card,
    borderTopWidth: 1,
    borderTopColor: colors.line,
    paddingTop: 9,
    paddingHorizontal: 6,
    paddingBottom: 18,
  },
  tabItem: { flex: 1, alignItems: 'center', gap: 4 },
  tabLabel: { fontFamily: fonts.bodySemiBold, fontSize: 10, color: colors.inkSoft },
  tabLabelActive: { fontFamily: fonts.bodyBold, fontSize: 10, color: colors.pine },
  cropBadge: { alignItems: 'center', justifyContent: 'center' },
  cropBadgeText: { fontFamily: fonts.monoSemiBold, color: colors.onPine, letterSpacing: 0.3 },
});
