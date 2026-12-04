// Suggestions.tsx
// The "what grows well near you right now" list (see engines/suggestions.ts),
// shared by setup's crop step and the crop picker. Each crop gets one
// short reason and an Add button; tapping Add again removes it.

import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { CropKey } from '../engines/scheduleEngine';
import { Suggestions, SuggestionGroup } from '../engines/suggestions';
import { cropLabel } from '../cropMeta';
import { colors, fonts, radius } from '../theme';
import { CropIcon } from './ui';
import { LineIcon } from './icons';

const GROUP_TITLE: Record<'indoors' | 'outside', string> = {
  indoors: 'Start indoors now',
  outside: 'Plant outside now',
};

/** What can go in now first, so the list is a plain answer to "what
 * should I plant?". When that's only a few crops (late fall, or once some
 * are already added), "Coming up" follows with the next ones and their
 * dates, so a short list doesn't read as all there is. With nothing
 * plantable now, the upcoming ones are the whole list. */
const SHORT_LIST = 4;
export function SuggestionsList({
  suggestions,
  isAdded,
  onToggle,
}: {
  suggestions: Suggestions;
  isAdded: (crop: CropKey) => boolean;
  onToggle: (crop: CropKey) => void;
}) {
  const nowGroups = (Object.keys(GROUP_TITLE) as ('indoors' | 'outside')[]).filter((g) => suggestions[g].length > 0);
  const nowCount = nowGroups.reduce((n, g) => n + suggestions[g].length, 0);
  const groups: { title: string; items: Suggestions[SuggestionGroup] }[] =
    nowGroups.length > 0
      ? nowGroups.map((g) => ({ title: GROUP_TITLE[g], items: suggestions[g] }))
      : suggestions.soon.length > 0
        ? [{ title: 'Best to plant next', items: suggestions.soon }]
        : [];
  if (nowCount > 0 && nowCount < SHORT_LIST && suggestions.soon.length > 0) {
    groups.push({ title: 'Coming up', items: suggestions.soon });
  }
  if (groups.length === 0) {
    return (
      <Text style={styles.empty}>
        Nothing new to plant right now. Tap "See all crops" to pick anything you'd love to eat, and GardenWise
        will tell you when.
      </Text>
    );
  }
  // One card, like the design: each group's title sits inside it.
  return (
    <View style={styles.card}>
      {groups.map((g, gi) => (
        <View key={g.title}>
          <Text style={[styles.groupTitle, gi === 0 ? styles.groupTitleFirst : styles.groupTitleNext]}>{g.title}</Text>
          {g.items.map((s) => {
            const added = isAdded(s.crop);
            return (
              <View key={s.crop} style={styles.row}>
                <CropIcon crop={s.crop} size={30} />
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={styles.name}>{cropLabel(s.crop)}</Text>
                  <Text style={styles.reason}>{s.reason}</Text>
                </View>
                <TouchableOpacity
                  onPress={() => onToggle(s.crop)}
                  style={[styles.add, added && styles.added]}
                  accessibilityRole="button"
                  accessibilityLabel={added ? `Remove ${cropLabel(s.crop)}` : `Add ${cropLabel(s.crop)}`}
                  hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                >
                  <LineIcon name={added ? 'check' : 'plus'} size={14} color={added ? colors.onPine : colors.ink} strokeWidth={2.4} />
                  <Text style={[styles.addText, added && styles.addedText]}>{added ? 'Added' : 'Add'}</Text>
                </TouchableOpacity>
              </View>
            );
          })}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  groupTitle: {
    fontFamily: fonts.bodyBold,
    fontSize: 12,
    letterSpacing: 0.7,
    textTransform: 'uppercase',
    paddingBottom: 4,
  },
  groupTitleFirst: { color: colors.pine, paddingTop: 12 },
  groupTitleNext: { color: colors.inkSoft, paddingTop: 16, borderTopWidth: 1, borderTopColor: colors.line },
  card: {
    backgroundColor: colors.card,
    borderRadius: 22,
    paddingHorizontal: 16,
    paddingBottom: 4,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 12,
    borderTopWidth: 1,
    borderTopColor: colors.line,
  },
  name: { fontFamily: fonts.bodyBold, fontSize: 15, color: colors.ink },
  reason: { fontFamily: fonts.body, fontSize: 12.5, lineHeight: 17, color: colors.inkSoft, marginTop: 4 },
  add: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderWidth: 1.5,
    borderColor: colors.ink,
    borderRadius: radius.pill,
    paddingVertical: 8,
    paddingHorizontal: 12,
  },
  added: { backgroundColor: colors.pine, borderColor: colors.pine },
  addText: { fontFamily: fonts.bodyBold, fontSize: 12.5, color: colors.ink },
  addedText: { color: colors.onPine },
  empty: { fontFamily: fonts.body, fontSize: 14, lineHeight: 20, color: colors.inkSoft },
});
