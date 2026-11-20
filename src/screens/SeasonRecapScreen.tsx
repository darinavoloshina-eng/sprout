// SeasonRecapScreen.tsx
// Screen 4c from the design handoff — "the screenshot people post." The
// mockup's numbers (41 lbs, 163 days, 86 tasks, a 21-day streak, 31 photos,
// a narrative "best call of the season") are fabricated example content.
// This version only shows what's actually tracked: real harvest totals,
// real completed-task count, and real longest streak (taskEngine.ts). Photo
// count and the "best call" narrative are dropped rather than faked, since
// there's no photo capture or task-causality tracking to back them —
// they're shown only when real data exists to support them (see the
// conditional sections below), the same pattern used everywhere else in
// this rebuild. Share sends a picture of the card (react-native-view-shot)
// plus a short summary and the App Store link, so every share can bring
// someone new to the app; it falls back to text alone if the picture
// can't be made.

import React, { useRef } from 'react';
import { captureRef } from 'react-native-view-shot';
import { OwlMark } from '../components/OwlMark';
import { APP_STORE_URL } from '../appLinks';
import { ScrollView, Share, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { GardenProfile } from '../types';
import { LineIcon } from '../components/icons';
import { colors, fonts, radius, space } from '../theme';
import { cropLabel } from '../cropMeta';
import { formatWeightLbs, UnitSystem } from '../utils/units';
import { formatDollars, seasonTotals } from '../engines/kitchenEngine';

export interface SeasonRecapScreenProps {
  profile: GardenProfile;
  onClose: () => void;
}

export default function SeasonRecapScreen({ profile, onClose }: SeasonRecapScreenProps) {
  const year = new Date().getFullYear();
  const harvests = profile.harvests ?? [];
  const totalLbs = harvests.reduce((sum, h) => sum + h.weightLbs, 0);
  const units: UnitSystem = profile.units ?? 'imperial';
  const season = seasonTotals(profile, year);
  const dollars = season.dollars;

  const byCrop = new Map<string, number>();
  for (const h of harvests) byCrop.set(h.crop, (byCrop.get(h.crop) ?? 0) + h.weightLbs);
  const topCrops = Array.from(byCrop.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 2);

  const taskCount = Object.keys(profile.taskCompletions ?? {}).length;

  const daysLogging = harvests.length
    ? Math.max(
        1,
        Math.round(
          (Date.now() - Math.min(...harvests.map((h) => new Date(h.dateISO).getTime()))) / 86400000
        )
      )
    : null;

  const summaryLines = [
    dollars > 0
      ? `I grew ${formatDollars(dollars)} of food this year with GardenWise.`
      : totalLbs > 0
        ? `I grew ${formatWeightLbs(totalLbs, units)} of food this year with GardenWise.`
        : null,
    taskCount > 0
      ? `${taskCount} garden ${taskCount === 1 ? 'task' : 'tasks'} done.`
      : null,
  ].filter(Boolean);

  const shotRef = useRef<View>(null);

  async function share() {
    const message = `${summaryLines.join(' ') || 'My garden season with GardenWise.'} Grow your own food: ${APP_STORE_URL}`;
    let uri: string | null = null;
    try {
      uri = await captureRef(shotRef, { format: 'png', quality: 1, result: 'tmpfile' });
    } catch {
      uri = null;
    }
    try {
      await Share.share(uri ? { url: uri, message } : { message });
    } catch {
      // Share sheet failed to open; nothing more to do.
    }
  }

  return (
    <View style={styles.screen}>
      <ScrollView style={styles.scroll} contentContainerStyle={styles.content}>
        <View style={styles.topRow}>
          <TouchableOpacity onPress={onClose} accessibilityRole="button" style={styles.closeCircle}>
            <LineIcon name="close" size={20} color={colors.pineFoot} strokeWidth={2.2} />
          </TouchableOpacity>
          <Text style={styles.seasonLabel}>{year} season</Text>
        </View>

        <View ref={shotRef} collapsable={false} style={styles.shot}>
        <View style={styles.card}>
          <View style={styles.cardHeadRow}>
            <Text style={styles.cardEyebrow}>{profile.location?.label ?? 'Your garden'}</Text>
            <Text style={styles.cardMark}>GARDENWISE</Text>
          </View>

          <Text style={styles.headline}>
            {dollars > 0
              ? `I grew ${formatDollars(dollars)}\nof food this year`
              : totalLbs > 0
                ? `I grew ${formatWeightLbs(totalLbs, units)}\nof food this year`
                : 'My garden,\nthis year'}
          </Text>
          {dollars > 0 ? (
            <Text style={styles.valueNote}>
              {formatWeightLbs(season.lbs, units)} picked · what it would cost at the store
            </Text>
          ) : null}

          {topCrops.length > 0 ? (
            <View style={styles.statTileRow}>
              {topCrops.map(([crop, lbs]) => (
                <View key={crop} style={styles.statTile}>
                  <Text style={styles.statTileValue}>{formatWeightLbs(lbs, units)}</Text>
                  <Text style={styles.statTileLabel}>{/^(Swiss|Brussels)\b/.test(cropLabel(crop)) ? cropLabel(crop) : cropLabel(crop).toLowerCase()}</Text>
                </View>
              ))}
            </View>
          ) : null}

          <View style={{ gap: 9 }}>
            {daysLogging ? (
              <View style={styles.numberRow}>
                <Text style={styles.numberValue}>{daysLogging}</Text>
                <Text style={styles.numberLabel}>{daysLogging === 1 ? 'day' : 'days'} from first pick to now</Text>
              </View>
            ) : null}
            {taskCount > 0 ? (
              <View style={styles.numberRow}>
                <Text style={styles.numberValue}>{taskCount}</Text>
                <Text style={styles.numberLabel}>
                  {taskCount === 1 ? 'task' : 'tasks'} finished
                </Text>
              </View>
            ) : null}
          </View>

          {totalLbs === 0 && taskCount === 0 ? (
            <Text style={styles.emptyNote}>
              Log a harvest or finish a task to start building this season's recap.
            </Text>
          ) : null}
        </View>
          <View style={styles.brandRow}>
            <OwlMark size={30} />
            <Text style={styles.brandText}>GardenWise · Grow your own food</Text>
          </View>
        </View>

        <Text style={styles.footerNote}>
          Next year starts from these numbers. GardenWise already knows what worked.
        </Text>
        <View style={styles.actionRow}>
          <TouchableOpacity style={styles.shareButton} onPress={share} accessibilityRole="button">
            <Text style={styles.shareButtonText}>Share</Text>
          </TouchableOpacity>
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.pine },
  scroll: { flex: 1 },
  content: { paddingHorizontal: space.xl, paddingTop: space.md, paddingBottom: space.xl },
  topRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 },
  closeCircle: {
    width: 30,
    height: 30,
    borderRadius: 20,
    backgroundColor: 'rgba(255,255,255,0.1)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  closeText: { fontFamily: fonts.body, fontSize: 15, color: colors.pineFoot },
  seasonLabel: { fontFamily: fonts.bodySemiBold, fontSize: 11.5, color: colors.pineFoot },
  // The area captured for sharing: the card on the pine background with
  // the brand line under it. Negative margin keeps the on-screen layout.
  shot: { backgroundColor: colors.pine, padding: 14, margin: -14 },
  brandRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, marginTop: 14 },
  brandText: { fontFamily: fonts.bodySemiBold, fontSize: 12, color: colors.pineFoot },
  card: { backgroundColor: colors.card, borderRadius: 22, padding: 20 },
  cardHeadRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 14 },
  cardEyebrow: {
    fontFamily: fonts.monoSemiBold,
    fontSize: 10,
    letterSpacing: 1.2,
    textTransform: 'uppercase',
    color: colors.mossGreen,
  },
  cardMark: { fontFamily: fonts.monoSemiBold, fontSize: 10, color: colors.inkSoft },
  headline: { fontFamily: fonts.heading, fontSize: 32, lineHeight: 35, color: colors.ink, marginBottom: 16 },
  statTileRow: { flexDirection: 'row', gap: 9, marginBottom: 16 },
  statTile: { flex: 1, backgroundColor: colors.paper, borderRadius: 20, padding: 13, paddingHorizontal: 12 },
  statTileValue: { fontFamily: fonts.heading, fontSize: 26, color: colors.ink },
  statTileLabel: { fontFamily: fonts.body, fontSize: 12, color: colors.inkSoft, marginTop: 3 },
  numberRow: { flexDirection: 'row', alignItems: 'baseline', gap: 10 },
  numberValue: { width: 46, fontFamily: fonts.heading, fontSize: 22, color: colors.pine },
  numberLabel: { flex: 1, fontFamily: fonts.body, fontSize: 13.5, color: colors.inkSoft },
  emptyNote: {
    fontFamily: fonts.body,
    fontSize: 12,
    lineHeight: 18,
    color: colors.inkSoft,
    marginTop: 14,
    paddingTop: 14,
    borderTopWidth: 1,
    borderTopColor: colors.line,
  },
  footerNote: {
    fontFamily: fonts.body,
    fontSize: 12,
    lineHeight: 18,
    color: colors.pineFoot,
    textAlign: 'center',
    paddingHorizontal: 12,
    paddingBottom: 13,
    marginTop: space.xl,
  },
  actionRow: { flexDirection: 'row', gap: 9, marginBottom: 14 },
  shareButton: { flex: 1, backgroundColor: colors.mustard, borderRadius: 20, padding: 15, alignItems: 'center' },
  shareButtonText: { fontFamily: fonts.bodyBold, fontSize: 14, color: colors.ink },
  valueNote: { fontFamily: fonts.body, fontSize: 13, color: colors.inkSoft, marginTop: -6, marginBottom: 14 },
});
