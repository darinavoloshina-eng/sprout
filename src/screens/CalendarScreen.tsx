// CalendarScreen.tsx
// The month grid: each day's tasks, harvest and seed-collection windows,
// dotted by category. There used to be a Pro "Season" lane chart behind a
// Month/Season toggle; it was removed as more confusing than helpful.
//
// The mockup's day dots assume a full per-day task-generation engine that
// doesn't exist here. What's real and shown instead: watering days (from
// scheduleEngine, recurring weekly) and scheduled reminders (real dated
// entries), category-tagged by a keyword read of their own headline text.

import React, { useMemo, useState } from 'react';
import { Linking, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { CropKey } from '../engines/scheduleEngine';
import { GardenProfile } from '../types';
import { colors, fonts, radius, space, page, sectionHeading } from '../theme';
import { cropPhoto } from '../cropPhotos';
import {
  CATEGORY_COLOR,
  TaskCategory,
  getTasksForDate,
  harvestWindowsFor,
  mergeWateringTasks,
  seedCollectionWindowsFor,
} from '../engines/taskEngine';
import { cropLabel } from '../cropMeta';
import { NEXT_ACTION } from '../plantStageContent';
import { CropIcon, IconCircle, TabBar, TabKey } from '../components/ui';
import { OwlMark } from '../components/OwlMark';
import { useToday } from '../hooks/useToday';

// One dot color per kind of day. Pruning is part of looking after plants, and
// its dark green couldn't be told from the other green at dot size.
const DOT_KEY: { label: string; categories: TaskCategory[]; color: string }[] = [
  { label: 'Garden job', categories: ['tend', 'prune'], color: CATEGORY_COLOR.tend },
  { label: 'Feed', categories: ['feed'], color: CATEGORY_COLOR.feed },
  { label: 'Harvest', categories: ['harvest'], color: CATEGORY_COLOR.harvest },
  { label: 'Collect seeds', categories: ['seed'], color: CATEGORY_COLOR.seed },
];

const WEEKDAY_LETTERS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];

function sameDay(a: Date, b: Date) {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}

export interface CalendarScreenProps {
  profile: GardenProfile;
  onOpenPaywall: () => void;
  onOpenLocation: () => void;
  onOpenSeedGuide?: () => void;
  activeTab?: TabKey;
  onTabPress?: (tab: TabKey) => void;
}

export default function CalendarScreen({
  profile,
  onOpenPaywall,
  onOpenLocation,
  onOpenSeedGuide,
  activeTab = 'calendar',
  onTabPress,
}: CalendarScreenProps) {
  const today = useToday();
  const [selected, setSelected] = useState(today);
  const [viewDate, setViewDate] = useState(() => new Date(today.getFullYear(), today.getMonth(), 1));
  // A new day arrived while Calendar was open (or suspended) on "today":
  // follow it, rather than leaving the selection on yesterday.
  const [shownToday, setShownToday] = useState(today);
  if (shownToday !== today) {
    setShownToday(today);
    if (sameDay(selected, shownToday)) {
      setSelected(today);
      setViewDate(new Date(today.getFullYear(), today.getMonth(), 1));
    }
  }

  const year = viewDate.getFullYear();
  const month = viewDate.getMonth();
  const isCurrentMonth = year === today.getFullYear() && month === today.getMonth();
  const monthLabel = viewDate.toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const firstWeekday = (new Date(year, month, 1).getDay() + 6) % 7; // Monday-first

  function goToMonth(delta: number) {
    const next = new Date(year, month + delta, 1);
    setViewDate(next);
    setSelected(next);
  }

  function goToToday() {
    setViewDate(new Date(today.getFullYear(), today.getMonth(), 1));
    setSelected(today);
  }

  function categoriesForDay(day: number): TaskCategory[] {
    const cats = new Set(getTasksForDate(profile, new Date(year, month, day), today).map((t) => t.category));
    return Array.from(cats);
  }

  // The key only explains what's on this month's page.
  const monthDays = Array.from({ length: daysInMonth }, (_, i) => i + 1);
  const monthCategories = new Set(monthDays.flatMap(categoriesForDay));
  const keyItems = DOT_KEY.filter((k) => k.categories.some((c) => monthCategories.has(c)));
  const monthHasHarvest = monthDays.some(hasHarvestWindow);
  const monthHasSeeds = monthDays.some(hasSeedWindow);

  function hasHarvestWindow(day: number): boolean {
    return harvestWindowsFor(profile, new Date(year, month, day)).length > 0;
  }

  function hasSeedWindow(day: number): boolean {
    return seedCollectionWindowsFor(profile, new Date(year, month, day)).length > 0;
  }

  const selectedTasks = useMemo(
    () => mergeWateringTasks(getTasksForDate(profile, selected, today)),
    [profile, selected, today]
  );
  const selectedHarvestWindows = useMemo(() => harvestWindowsFor(profile, selected), [profile, selected]);
  const selectedSeedWindows = useMemo(() => seedCollectionWindowsFor(profile, selected), [profile, selected]);
  const dayHeader = `${selected.toLocaleDateString(undefined, { weekday: 'short' })} ${selected.getDate()} · ${
    selectedTasks.length
  } ${selectedTasks.length === 1 ? 'task' : 'tasks'}`;

  return (
    <View style={styles.screen}>
      <ScrollView style={styles.scroll} contentContainerStyle={styles.content}>
        <Text style={styles.eyebrow}>Calendar</Text>
        <View style={styles.headerRow}>
          <View style={styles.monthNavRow}>
              <TouchableOpacity
                onPress={() => goToMonth(-1)}
                accessibilityRole="button"
                accessibilityLabel="Previous month"
                style={styles.monthNavBtn}
              >
                <Text style={styles.monthNavArrow}>‹</Text>
              </TouchableOpacity>
              <Text style={styles.title} numberOfLines={1} adjustsFontSizeToFit>
                {monthLabel}
              </Text>
              <TouchableOpacity
                onPress={() => goToMonth(1)}
                accessibilityRole="button"
                accessibilityLabel="Next month"
                style={styles.monthNavBtn}
              >
                <Text style={styles.monthNavArrow}>›</Text>
              </TouchableOpacity>
            </View>
        </View>

        {!isCurrentMonth ? (
          <TouchableOpacity onPress={goToToday} accessibilityRole="button" style={styles.todayLink}>
            <Text style={styles.todayLinkText}>‹ Back to today</Text>
          </TouchableOpacity>
        ) : null}

          <>
            <View style={styles.gridCard}>
              <View style={styles.weekRow}>
                {WEEKDAY_LETTERS.map((l, i) => (
                  <Text key={i} style={styles.weekLetter}>
                    {l}
                  </Text>
                ))}
              </View>
              <View style={styles.daysGrid}>
                {Array.from({ length: firstWeekday }).map((_, i) => (
                  <View key={`pad-${i}`} style={styles.dayCell} />
                ))}
                {Array.from({ length: daysInMonth }).map((_, i) => {
                  const day = i + 1;
                  const date = new Date(year, month, day);
                  const isToday = sameDay(date, today);
                  const isSelected = sameDay(date, selected);
                  const cats = categoriesForDay(day);
                  const inSeedWindow = hasSeedWindow(day);
                  // A day inside both windows at once is rare (a final
                  // harvest's seed window and another crop's harvest window
                  // overlapping), and the two tints can't be shown at once
                  // in a cell this small — seeds wins arbitrarily since a
                  // one-time seed window is shorter-lived and easier to
                  // miss than a multi-week harvest window.
                  const inHarvestWindow = !inSeedWindow && hasHarvestWindow(day);
                  return (
                    <TouchableOpacity
                      key={day}
                      style={[
                        styles.dayCell,
                        inHarvestWindow && styles.dayCellHarvestWindow,
                        inSeedWindow && styles.dayCellSeedWindow,
                      ]}
                      onPress={() => setSelected(date)}
                      accessibilityRole="button"
                    >
                      <View style={[styles.dayCircle, isSelected && styles.dayCircleSelected, isToday && styles.dayCircleToday]}>
                        <Text style={[styles.dayNumber, isSelected && styles.dayNumberSelected, isToday && styles.todayNumber]}>
                          {day}
                        </Text>
                      </View>
                      <View style={styles.dotRow}>
                        {DOT_KEY.filter((k) => k.categories.some((c) => cats.includes(c)))
                          .slice(0, 3)
                          .map((k) => (
                            <View key={k.label} style={[styles.dot, { backgroundColor: k.color }]} />
                          ))}
                      </View>
                    </TouchableOpacity>
                  );
                })}
              </View>
              {keyItems.length > 0 || monthHasHarvest || monthHasSeeds ? (
                <View style={styles.legendRow}>
                  {keyItems.map((k) => (
                    <View key={k.label} style={styles.legendItem}>
                      <View style={[styles.legendDot, { backgroundColor: k.color }]} />
                      <Text style={styles.legendText}>{k.label}</Text>
                    </View>
                  ))}
                  {monthHasHarvest ? (
                    <View style={styles.legendItem}>
                      <View style={styles.legendSwatch} />
                      <Text style={styles.legendText}>May be ready to pick</Text>
                    </View>
                  ) : null}
                  {monthHasSeeds ? (
                    <View style={styles.legendItem}>
                      <View style={[styles.legendSwatch, { backgroundColor: colors.seedBrownBg }]} />
                      <Text style={styles.legendText}>Seeds may be ready</Text>
                    </View>
                  ) : null}
                </View>
              ) : null}
            </View>

            <Text style={styles.dayHeader}>{dayHeader}</Text>
            {selectedHarvestWindows.length > 0 ? (
              <View style={styles.harvestWindowCard}>
                {selectedHarvestWindows.map((w) => (
                  <View key={w.crop} style={styles.harvestWindowRow}>
                    <CropIcon crop={w.crop} size={18} />
                    <Text style={styles.harvestWindowText}>
                      {cropLabel(w.crop)} may be ready to harvest around now
                    </Text>
                  </View>
                ))}
              </View>
            ) : null}
            {selectedSeedWindows.length > 0 ? (
              <View style={styles.seedWindowCard}>
                {selectedSeedWindows.map((w) => (
                  <View key={w.harvestId} style={styles.harvestWindowRow}>
                    <CropIcon crop={w.crop} size={18} />
                    <Text style={styles.seedWindowText}>
                      {cropLabel(w.crop)} seeds may be ready to collect around now
                    </Text>
                  </View>
                ))}
              </View>
            ) : null}
            {selectedTasks.length === 0 && selectedHarvestWindows.length === 0 && selectedSeedWindows.length === 0 ? (
              <View style={styles.emptyCard}>
                <OwlMark size={44} />
                <Text style={styles.emptyText}>A quiet day. Nothing to do.</Text>
              </View>
            ) : selectedTasks.length > 0 ? (
              <View style={{ gap: space.md }}>
                {selectedTasks.map((t, i) => (
                  <View key={i} style={styles.taskRow}>
                    {t.crop && cropPhoto(t.crop) ? (
                      <CropIcon crop={t.crop} size={32} />
                    ) : (
                      <IconCircle glyph={t.icon} size={42} />
                    )}
                    <View style={{ flex: 1 }}>
                      <Text style={styles.taskTitle}>{t.title}</Text>
                      <Text style={styles.taskDetail}>{t.detail}</Text>
                      {t.buyUrl ? (
                        <View style={styles.buyRow}>
                          <TouchableOpacity
                            onPress={() => Linking.openURL(t.buyUrl!)}
                            style={styles.buyNowPill}
                            accessibilityRole="button"
                            accessibilityLabel="Buy now on Amazon"
                          >
                            <Text style={styles.buyNowText}>Buy now →</Text>
                          </TouchableOpacity>
                          <Text style={styles.affiliateNote}>Affiliate link</Text>
                        </View>
                      ) : null}
                      {t.guide && onOpenSeedGuide ? (
                        <TouchableOpacity onPress={onOpenSeedGuide} style={styles.guidePill} accessibilityRole="button">
                          <Text style={styles.guideText}>How to start seeds →</Text>
                        </TouchableOpacity>
                      ) : null}
                    </View>
                  </View>
                ))}
              </View>
            ) : null}
          </>
      </ScrollView>

      <TabBar active={activeTab} onPress={onTabPress} />
    </View>
  );
}

const styles = StyleSheet.create({
  buyRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  affiliateNote: { fontFamily: fonts.body, fontSize: 11, color: colors.inkSoft, marginTop: 8 },
  screen: { flex: 1, backgroundColor: colors.paper },
  scroll: { flex: 1 },
  content: { ...page },
  // Same place and size as ScreenHeader's on the other tab pages.
  eyebrow: { marginTop: space.lg, marginBottom: -space.sm, fontFamily: fonts.bodyBold, fontSize: 14, lineHeight: 20, color: colors.pine },
  headerRow: { marginBottom: space.md, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  monthNavRow: { flexShrink: 1, flexDirection: 'row', alignItems: 'center', gap: 12 },
  monthNavBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: colors.card,
    alignItems: 'center',
    justifyContent: 'center',
  },
  monthNavArrow: { fontFamily: fonts.bodyBold, fontSize: 20, color: colors.pine, marginTop: -2 },
  title: { flexShrink: 1, fontFamily: fonts.heading, fontSize: 32, lineHeight: 36, color: colors.ink },
  todayLink: { alignSelf: 'flex-start' },
  todayLinkText: { fontFamily: fonts.bodyBold, fontSize: 13.5, color: colors.pine, textDecorationLine: 'underline' },
  toggle: {
    flexDirection: 'row',
    gap: 3,
    backgroundColor: colors.seasonTrack,
    borderRadius: 11,
    padding: 3,
  },
  toggleBtn: { borderRadius: 9, paddingVertical: 5, paddingHorizontal: 11 },
  toggleBtnActive: { backgroundColor: colors.pine },
  toggleText: { fontFamily: fonts.bodySemiBold, fontSize: 11, color: colors.inkSoft },
  toggleTextActive: { fontFamily: fonts.bodyBold, fontSize: 11, color: colors.onPine },
  gridCard: { backgroundColor: colors.card, borderRadius: 22, padding: 16 },
  weekRow: { flexDirection: 'row', marginBottom: 6 },
  weekLetter: {
    flex: 1,
    textAlign: 'center',
    fontFamily: fonts.mono,
    fontSize: 13,
    color: colors.inkSoft,
  },
  daysGrid: { flexDirection: 'row', flexWrap: 'wrap' },
  // A hair under a seventh: exactly 1/7 could round up to a pixel too wide
  // for seven to fit, which pushed Sunday onto the next row and put every
  // later date under the wrong weekday (seen at 402pt wide, 2026-12-04).
  dayCell: { width: '14.28%', alignItems: 'center', paddingVertical: 4, gap: 2 },
  dayCellHarvestWindow: { backgroundColor: colors.sevFyiBg, borderRadius: 4 },
  dayCellSeedWindow: { backgroundColor: colors.seedBrownBg, borderRadius: 4 },
  dayNumber: { fontFamily: fonts.bodyMedium, fontSize: 15, color: colors.ink },
  dayNumberSelected: { color: colors.mossGreen, fontFamily: fonts.bodyBold },
  // Every day sits in the same circle, so the rows line up. Today is filled,
  // the day you tapped has a ring.
  dayCircle: {
    width: 30,
    height: 30,
    borderRadius: 15,
    borderWidth: 2,
    borderColor: 'transparent',
    alignItems: 'center',
    justifyContent: 'center',
  },
  dayCircleSelected: { borderColor: colors.pine },
  dayCircleToday: { backgroundColor: colors.pine, borderColor: colors.pine },
  todayNumber: { fontFamily: fonts.bodyBold, fontSize: 15, color: colors.onPine },
  dotRow: { flexDirection: 'row', gap: 2, height: 6, justifyContent: 'center' },
  dot: { width: 6, height: 6, borderRadius: 3 },
  legendRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 11,
    marginTop: 11,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: colors.line,
    alignItems: 'center',
  },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  legendDot: { width: 8, height: 8, borderRadius: 4 },
  legendSwatch: { width: 12, height: 12, borderRadius: 3, backgroundColor: colors.sevFyiBg },
  legendText: { fontFamily: fonts.bodySemiBold, fontSize: 13, color: colors.inkSoft },
  harvestWindowCard: {
    backgroundColor: colors.sevFyiBg,
    borderRadius: 20,
    padding: 12,
    gap: 8,
  },
  harvestWindowRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  harvestWindowIcon: { fontSize: 18 },
  harvestWindowText: { flex: 1, fontFamily: fonts.bodySemiBold, fontSize: 13, color: colors.sevFyiText },
  seedWindowCard: {
    backgroundColor: colors.seedBrownBg,
    borderRadius: 20,
    padding: 12,
    gap: 8,
  },
  seedWindowText: { flex: 1, fontFamily: fonts.bodySemiBold, fontSize: 13, color: colors.seedBrown },
  dayHeader: {
    ...sectionHeading,
    fontFamily: fonts.bodySemiBold,
    fontSize: 11,
    letterSpacing: 0.5,
    textTransform: 'uppercase',
    color: colors.inkSoft,
  },
  emptyCard: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: colors.card, borderRadius: 20, padding: 16 },
  emptyText: { fontFamily: fonts.body, fontSize: 14, color: colors.inkSoft },
  taskRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: colors.card,
    borderRadius: 20,
    paddingVertical: 12,
    paddingLeft: 12,
    paddingRight: 16,
  },
  taskIconWrap: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  taskIconText: { fontSize: 16 },
  taskTitle: { fontFamily: fonts.bodyBold, fontSize: 15, color: colors.ink },
  taskDetail: { fontFamily: fonts.body, fontSize: 13, lineHeight: 18, color: colors.inkSoft, marginTop: 4 },
  buyNowPill: {
    marginTop: 8,
    alignSelf: 'flex-start',
    borderWidth: 1.5,
    borderColor: colors.clay,
    borderRadius: radius.pill,
    paddingVertical: 4,
    paddingHorizontal: 12,
  },
  buyNowText: { fontFamily: fonts.bodySemiBold, fontSize: 11.5, color: colors.clay },
  guidePill: {
    marginTop: 8,
    alignSelf: 'flex-start',
    borderWidth: 1.5,
    borderColor: colors.mossGreen,
    borderRadius: radius.pill,
    paddingVertical: 4,
    paddingHorizontal: 12,
  },
  guideText: { fontFamily: fonts.bodySemiBold, fontSize: 11.5, color: colors.mossGreen },
  seasonLockCard: {
    backgroundColor: colors.card,
    borderWidth: 1.5,
    borderColor: colors.line,
    borderRadius: radius.xl,
    padding: space.lg,
    alignItems: 'center',
    gap: space.sm,
    marginTop: space.xl,
  },
  seasonLockIcon: { fontSize: 22 },
  seasonLockTitle: { fontFamily: fonts.bodyBold, fontSize: 15, color: colors.ink },
  seasonLockBody: {
    fontFamily: fonts.body,
    fontSize: 12.5,
    lineHeight: 19,
    color: colors.inkSoft,
    textAlign: 'center',
  },
  seasonLockCta: {
    fontFamily: fonts.bodyBold,
    fontSize: 12.5,
    color: colors.mossGreen,
    marginTop: 4,
  },
  seasonChartCard: {
    backgroundColor: colors.card,
    borderWidth: 1.5,
    borderColor: colors.line,
    borderRadius: radius.xl,
    padding: 13,
    marginTop: space.sm,
  },
  seasonMonthRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginLeft: 84,
    marginBottom: 8,
  },
  seasonMonthLabel: { fontFamily: fonts.mono, fontSize: 9, color: colors.inkSoft },
  seasonLanesWrap: { flexDirection: 'row', gap: 8 },
  seasonLabelCol: { width: 76, gap: 8 },
  seasonLaneLabelRow: { justifyContent: 'center', height: 20 },
  seasonLaneLabel: { fontFamily: fonts.bodySemiBold, fontSize: 10, color: colors.ink },
  seasonTrackCol: { flex: 1, position: 'relative', gap: 8 },
  seasonLaneTrack: {
    height: 20,
    borderRadius: 6,
    backgroundColor: colors.seasonTrack,
    position: 'relative',
    overflow: 'hidden',
  },
  seasonSeg: { position: 'absolute', top: 0, bottom: 0 },
  seasonSegSow: { backgroundColor: colors.mossGreen, opacity: 0.4 },
  seasonSegGrow: { backgroundColor: colors.mossGreen },
  seasonSegHarvest: { backgroundColor: colors.mustard },
  seasonNowLine: { position: 'absolute', top: 0, bottom: 0, width: 1.5, backgroundColor: colors.clay },
  seasonNowLabelWrap: { position: 'absolute', top: -13, marginLeft: -11 },
  seasonNowLabel: {
    fontFamily: fonts.mono,
    fontSize: 8,
    letterSpacing: 0.5,
    color: colors.clay,
  },
  milestoneRowNext: { backgroundColor: colors.selectedBg, borderColor: colors.mossGreen },
  milestoneDate: { fontFamily: fonts.mono, fontSize: 11, color: colors.inkSoft },
});
