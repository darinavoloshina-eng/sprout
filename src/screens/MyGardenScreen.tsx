// MyGardenScreen.tsx
// Screen 3a from the design handoff — "the tab that had no screen." One card
// per selected crop, linking into the plant detail / photo timeline (5a).
//
// The design shows exact sown/end calendar dates and a precise "Week 11"
// label. A crop with a real plantedDates entry (see taskEngine.ts's
// effectiveBucket/plantedAgoLabel — set by "Mark as planted today") shows
// that precise, continuously-updating elapsed time ("13 days ago", "6
// weeks ago") instead of a static range. Bucket-only crops (backdated via
// a pill — "1-4 wks ago" — rather than marked planted with a real date)
// still can't support that level of precision, so those labels stay
// adapted to what's actually known. Season-bar proportions (sow/grow/
// harvest split) and the harvest-log preview are static per crop until a
// real task/harvest data model exists — same placeholder approach as 5a's
// stats.
//
// Free is a count (FREE_CROP_LIMIT), not a fixed crop list, so
// availableCrops below is always the full catalog — see the matching
// comment in EditCropsScreen.tsx, which is what actually enforces the cap.

import React, { useState } from 'react';
import { Alert, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { CropKey } from '../engines/scheduleEngine';
import { GardenProfile } from '../types';
import { colors, fonts, radius, space } from '../theme';
import { LineIcon } from '../components/icons';
import { cropPhoto } from '../cropPhotos';
import { CROP_CATEGORY, CropCategory, cropIconBg, cropLabel, FREE_CROP_LIMIT, isOfferedCategory, isOfferedCrop, plantedBucketsFor } from '../cropMeta';
import { PlantedBackdate } from '../engines/alertsEngine';
import { BUCKET_LABEL, NEXT_ACTION, nextActionIcon, SEASON_SHAPE, STAGE_HEADLINE } from '../plantStageContent';
import { plantingGuidanceFor } from '../engines/plantingGuide';
import { seasonNote } from '../engines/seasonFit';
import { confirmPlanting } from '../components/confirmPlanting';
import {
  assumedPlantedDateForBucket,
  effectiveBackdate,
  effectiveBucket,
  markPlanted,
  plantedAgoLabel,
} from '../engines/taskEngine';
import { formatWeightLbs, UnitSystem } from '../utils/units';
import { saveProfile } from '../api/storage';
import { CropIcon, TabBar, TabKey } from '../components/ui';

const FREE_CROPS: CropKey[] = ['tomatoes', 'cucumbers', 'lettuce', 'carrots'];
const PRO_CROPS: CropKey[] = [
  'peppers',
  'basil',
  'potatoes',
  'garlic',
  'strawberries',
  'squash',
  'corn',
  'onions',
  'broccoli',
  'cauliflower',
  'cabbage',
  'kale',
  'spinach',
  'chard',
  'beets',
  'radishes',
  'turnips',
  'peas',
  'beans',
  'zucchini',
  'pumpkin',
  'eggplant',
  'celery',
  'asparagus',
  'brusselssprouts',
  'leeks',
  'okra',
  'sweetpotatoes',
  'rutabaga',
  'kohlrabi',
  'arugula',
  'collards',
  'bokchoy',
  'cilantro',
  'parsley',
  'mint',
  'rosemary',
  'thyme',
  'oregano',
  'dill',
  'chives',
  'sage',
  'watermelon',
  'cantaloupe',
  'blueberries',
  'raspberries',
  'blackberries',
  'grapes',
  'rhubarb',
  'figs',
  'marigold',
  'zinnia',
  'sunflower',
  'cosmos',
  'nasturtium',
  'pansy',
  'dahlias',
  'lemon',
  'lime',
  'orange',
  'kumquat',
  'olive',
  'avocado',
  'pomegranate',
  'peach',
  'cherry',
  'apple',
  'pear',
  'plum',
  'greenonions',
  'tomatillos',
];

/** 'all' isn't a real CropCategory (see cropMeta.ts) — it's a My Garden-only
 * view that skips the category filter entirely, so it's typed as an addition
 * on top of CropCategory here rather than widening that shared type (which
 * would force EditCropsScreen/OnboardingScreen's crop pickers, where "every
 * category at once" doesn't make sense, to account for it too). */
type GardenCategoryFilter = CropCategory | 'all';

const CATEGORY_OPTIONS: { key: GardenCategoryFilter; label: string; icon: string }[] = [
  { key: 'vegetable', label: 'Vegetables', icon: '🥕' },
  { key: 'fruit', label: 'Fruit', icon: '🍓' },
  { key: 'herb', label: 'Herbs', icon: '🌿' },
  { key: 'flower', label: 'Flowers', icon: '🌻' },
  { key: 'tree', label: 'Trees', icon: '🌳' },
  { key: 'all', label: 'All', icon: '🌱' },
];

export interface MyGardenScreenProps {
  profile: GardenProfile;
  onProfileChange: (p: GardenProfile) => void;
  onOpenCrop: (crop: CropKey) => void;
  /** Passed the category currently being browsed, so "+ Add a crop" opens
   * the crop picker to that same category instead of always defaulting
   * back to Vegetables. */
  onAddCrop: (category: CropCategory | 'all') => void;
  onOpenLog: () => void;
  onRemoveCrop: (crop: CropKey) => void;
  activeTab?: TabKey;
  onTabPress?: (tab: TabKey) => void;
}

export default function MyGardenScreen({
  profile,
  onProfileChange,
  onOpenCrop,
  onAddCrop,
  onOpenLog,
  onRemoveCrop,
  activeTab = 'garden',
  onTabPress,
}: MyGardenScreenProps) {
  function confirmRemoveCrop(crop: CropKey) {
    Alert.alert(
      `Remove ${cropLabel(crop)}?`,
      "It'll come off My Garden and stop generating tasks. Its photos and harvest history are kept.",
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Remove', style: 'destructive', onPress: () => onRemoveCrop(crop) },
      ]
    );
  }

  function save(updated: GardenProfile) {
    onProfileChange(updated);
    saveProfile(updated).catch(() => {});
  }

  function planForSpring(crop: CropKey) {
    const plantedDates = { ...profile.plantedDates };
    delete plantedDates[crop];
    save({ ...profile, plantedWeeks: { ...profile.plantedWeeks, [crop]: 'w0' }, plantedDates });
  }

  function handleMarkPlanted(crop: CropKey) {
    confirmPlanting(profile, crop, new Date(), () => save(markPlanted(profile, crop)), () => planForSpring(crop));
  }

  // A manual backdate pick is a deliberate correction, so it always wins
  // over whatever exact date was tracked before — but rather than clearing
  // that date outright, it's replaced with a fresh best-guess for the new
  // bucket (see assumedPlantedDateForBucket) so succession and feed
  // reminders still have something to anchor to. Mirrors EditCropsScreen's
  // setPlantedWeek.
  function setPlantedWeek(crop: CropKey, bucket: PlantedBackdate) {
    const assumed = assumedPlantedDateForBucket(bucket);
    if (assumed) {
      confirmPlanting(profile, crop, new Date(assumed), () => applyPlantedWeek(crop, bucket), () => planForSpring(crop));
    } else {
      applyPlantedWeek(crop, bucket);
    }
  }

  function applyPlantedWeek(crop: CropKey, bucket: PlantedBackdate) {
    const assumedDate = assumedPlantedDateForBucket(bucket);
    const plantedDates = { ...profile.plantedDates };
    if (assumedDate) plantedDates[crop] = assumedDate;
    else delete plantedDates[crop];
    const updated: GardenProfile = {
      ...profile,
      plantedWeeks: { ...profile.plantedWeeks, [crop]: bucket },
      plantedDates,
    };
    onProfileChange(updated);
    saveProfile(updated).catch(() => {});
  }

  const [category, setCategory] = useState<GardenCategoryFilter>('all');
  const [categoryMenuOpen, setCategoryMenuOpen] = useState(false);
  const [editingPlantedFor, setEditingPlantedFor] = useState<CropKey | null>(null);
  const categoryOptions = CATEGORY_OPTIONS.filter((o) => isOfferedCategory(o.key, profile.crops));
  const activeCategoryOption = CATEGORY_OPTIONS.find((o) => o.key === category)!;

  const totalLbs = (profile.harvests ?? []).reduce((sum, h) => sum + h.weightLbs, 0);
  const crops = profile.crops.filter((c): c is CropKey => c !== 'other');
  const visibleCrops = (category === 'all' ? crops : crops.filter((c) => CROP_CATEGORY[c] === category))
    .slice()
    .sort((a, b) => cropLabel(a).localeCompare(cropLabel(b)));
  // Free is a count, not a fixed crop list, so the full catalog is always
  // browsable/addable here — EditCropsScreen is what actually opens the
  // paywall once a free garden hits FREE_CROP_LIMIT.
  const availableCrops = [...FREE_CROPS, ...PRO_CROPS].filter((c) => isOfferedCrop(c, profile.crops));
  // Scoped to the active category tab — the "+ Add a crop" card opens the
  // picker to this same category, so it only shows when there's something
  // left to add there. "All" is the one exception, matching its own
  // unfiltered crop list above.
  const missingCrops = availableCrops.filter(
    (c) => !profile.crops.includes(c) && (category === 'all' || CROP_CATEGORY[c] === category)
  );
  const units: UnitSystem = profile.units ?? 'imperial';

  return (
    <View style={styles.screen}>
      <ScrollView style={styles.scroll} contentContainerStyle={styles.content}>
        <View style={styles.headerRow}>
          <View>
            <Text style={styles.eyebrow}>Garden</Text>
            <Text style={styles.title}>My Garden</Text>
          </View>
          <Text style={styles.cropCount}>
            {crops.length} of {profile.isPro ? availableCrops.length : FREE_CROP_LIMIT} crops
          </Text>
        </View>

        {crops.length > 0 ? (
          <TouchableOpacity
            style={styles.categoryDropdown}
            onPress={() => setCategoryMenuOpen((o) => !o)}
            accessibilityRole="button"
            accessibilityLabel={`Category: ${activeCategoryOption.label}`}
          >
            <Text style={styles.categoryDropdownIcon}>{activeCategoryOption.icon}</Text>
            <Text style={styles.categoryDropdownLabel}>{activeCategoryOption.label}</Text>
            <Text style={styles.categoryDropdownCount}>{visibleCrops.length}</Text>
            <Text style={styles.categoryDropdownChevron}>{categoryMenuOpen ? '▴' : '▾'}</Text>
          </TouchableOpacity>
        ) : null}

        {categoryMenuOpen ? (
          <View style={styles.categoryMenu}>
            {categoryOptions.map((opt, i) => {
              const sel = opt.key === category;
              const count = opt.key === 'all' ? crops.length : crops.filter((c) => CROP_CATEGORY[c] === opt.key).length;
              return (
                <TouchableOpacity
                  key={opt.key}
                  style={[
                    styles.categoryMenuItem,
                    i === categoryOptions.length - 1 && styles.categoryMenuItemLast,
                    sel && styles.categoryMenuItemSelected,
                  ]}
                  onPress={() => {
                    setCategory(opt.key);
                    setCategoryMenuOpen(false);
                  }}
                  accessibilityRole="menuitem"
                  accessibilityState={{ selected: sel }}
                >
                  <Text style={styles.categoryMenuIcon}>{opt.icon}</Text>
                  <Text style={sel ? styles.categoryMenuLabelSelected : styles.categoryMenuLabel}>
                    {opt.label}
                  </Text>
                  <Text style={styles.categoryMenuCount}>{count}</Text>
                  {sel ? <Text style={styles.categoryMenuCheck}>✓</Text> : null}
                </TouchableOpacity>
              );
            })}
          </View>
        ) : null}

        {/* At the top, where people look for it, not after every crop card. */}
        {missingCrops.length > 0 ? (
          <TouchableOpacity
            style={styles.addCard}
            onPress={() => onAddCrop(category)}
            accessibilityRole="button"
          >
            <View style={styles.addIconWrap}>
              <Text style={styles.addIconText}>+</Text>
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.addTitle}>Add a crop</Text>
            </View>
          </TouchableOpacity>
        ) : null}

        {crops.length > 0 && visibleCrops.length === 0 ? (
          <View style={styles.categoryEmptyCard}>
            <Text style={styles.categoryEmptyText}>No {activeCategoryOption.label.toLowerCase()} in your garden yet.</Text>
          </View>
        ) : null}

        {visibleCrops.map((crop) => {
          const bucket = effectiveBucket(profile, crop);
          const notPlanted = bucket === 'w0';
          const guidance = notPlanted ? plantingGuidanceFor(crop, profile.frostDates) : null;
          const shape = SEASON_SHAPE[crop];
          const season = notPlanted ? null : seasonNote(profile, crop);
          const stage = notPlanted ? guidance!.headline : season?.headline ?? STAGE_HEADLINE[crop]?.[bucket] ?? '';
          const next = notPlanted ? guidance!.detail : season?.detail ?? NEXT_ACTION[crop]?.[bucket] ?? '';
          const agoLabel = plantedAgoLabel(profile, crop) ?? BUCKET_LABEL[effectiveBackdate(profile, crop)];

          return (
            <TouchableOpacity
              key={crop}
              style={styles.cropCard}
              onPress={() => onOpenCrop(crop)}
              accessibilityRole="button"
            >
              <TouchableOpacity
                style={styles.removeButton}
                onPress={() => confirmRemoveCrop(crop)}
                accessibilityRole="button"
                accessibilityLabel={`Remove ${cropLabel(crop)}`}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              >
                <Text style={styles.removeButtonText}>✕</Text>
              </TouchableOpacity>

              <View style={styles.cropHeadRow}>
                <View style={[styles.cropIconWrap, { backgroundColor: cropIconBg(crop) }]}>
                  <CropIcon crop={crop} size={cropPhoto(crop) ? 32 : 20} />
                </View>
                <View style={styles.cropHeadText}>
                  <Text style={styles.cropName}>{cropLabel(crop)}</Text>
                  <Text style={styles.cropStage}>{stage}</Text>
                </View>
                <Text style={styles.chevron}>›</Text>
              </View>

              {shape && !notPlanted ? (
                <View>
                  <View style={styles.seasonTrack}>
                    <View
                      style={[styles.seasonSeg, styles.seasonSow, { width: `${shape.sow}%` }]}
                    />
                    <View
                      style={[
                        styles.seasonSeg,
                        styles.seasonGrow,
                        { left: `${shape.sow}%`, width: `${shape.grow}%` },
                      ]}
                    />
                    <View
                      style={[
                        styles.seasonSeg,
                        styles.seasonHarvest,
                        { left: `${shape.sow + shape.grow}%`, width: `${shape.harvest}%` },
                      ]}
                    />
                  </View>
                  <View style={styles.seasonLabels}>
                    <View style={styles.seasonLabelPlantedRow}>
                      <Text style={styles.seasonLabel}>PLANTED {agoLabel.toUpperCase()}</Text>
                      <TouchableOpacity
                        onPress={() => setEditingPlantedFor(editingPlantedFor === crop ? null : crop)}
                        accessibilityRole="button"
                        accessibilityLabel={`Edit when ${cropLabel(crop)} was planted`}
                        hitSlop={{ top: 8, bottom: 8, left: 4, right: 8 }}
                      >
                        <Text style={styles.editPlantedLink}>
                          {editingPlantedFor === crop ? 'DONE' : 'EDIT'}
                        </Text>
                      </TouchableOpacity>
                    </View>
                    <Text style={styles.seasonLabel}>~{shape.weeks} WK SEASON</Text>
                  </View>

                  {editingPlantedFor === crop ? (
                    <View style={styles.editPlantedPanel}>
                      <Text style={styles.bucketPrompt}>When did you plant it?</Text>
                      <View style={styles.pillRow}>
                        {plantedBucketsFor(crop)
                          .filter((b) => b.key !== 'w0')
                          .map((b) => {
                            const sel = effectiveBackdate(profile, crop) === b.key;
                            return (
                              <TouchableOpacity
                                key={b.key}
                                style={[styles.pill, sel && styles.pillSelected]}
                                onPress={() => setPlantedWeek(crop, b.key)}
                                accessibilityRole="radio"
                                accessibilityState={{ selected: sel }}
                              >
                                <Text style={sel ? styles.pillTextSelected : styles.pillText}>{b.label}</Text>
                              </TouchableOpacity>
                            );
                          })}
                      </View>
                    </View>
                  ) : null}
                </View>
              ) : null}

              {next ? (
                <View style={styles.nextStrip}>
                  <Text style={styles.nextIcon}>{notPlanted ? '🌱' : season?.icon ?? nextActionIcon(next)}</Text>
                  <Text style={styles.nextText}>
                    <Text style={styles.nextBold}>{notPlanted ? 'Plan: ' : 'Next: '}</Text>
                    {next}
                  </Text>
                </View>
              ) : null}

              {notPlanted ? (
                <TouchableOpacity
                  style={styles.markPlantedButton}
                  onPress={() => handleMarkPlanted(crop)}
                  accessibilityRole="button"
                  accessibilityLabel={`Mark ${cropLabel(crop)} as planted today`}
                >
                  <Text style={styles.markPlantedButtonText}>✓ Mark as planted today</Text>
                </TouchableOpacity>
              ) : null}
            </TouchableOpacity>
          );
        })}


        <TouchableOpacity style={styles.logRow} onPress={onOpenLog} accessibilityRole="button">
          <View style={styles.logIconWrap}>
            <LineIcon name="basket" size={19} color={colors.ink} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.logTitle}>Harvest log</Text>
            <Text style={styles.logSub}>
              {totalLbs > 0 ? `${formatWeightLbs(totalLbs, units)} picked this season` : 'Nothing logged yet'}
            </Text>
          </View>
          <Text style={styles.chevron}>›</Text>
        </TouchableOpacity>
      </ScrollView>

      <TabBar active={activeTab} onPress={onTabPress} />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.paper },
  scroll: { flex: 1 },
  content: {
    paddingHorizontal: space.xl,
    paddingTop: space.md,
    paddingBottom: space.xl,
    gap: 11,
  },
  headerRow: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between' },
  eyebrow: {
    fontFamily: fonts.monoSemiBold,
    fontSize: 10.5,
    letterSpacing: 1.2,
    textTransform: 'uppercase',
    color: colors.mossGreen,
    marginBottom: 6,
  },
  title: { fontFamily: fonts.heading, fontSize: 24, lineHeight: 26, color: colors.pine },
  cropCount: { fontFamily: fonts.monoSemiBold, fontSize: 11, color: colors.inkSoft },
  categoryDropdown: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    alignSelf: 'flex-start',
    backgroundColor: colors.card,
    borderWidth: 1.5,
    borderColor: colors.line,
    borderRadius: radius.pill,
    paddingVertical: 9,
    paddingHorizontal: 14,
  },
  categoryDropdownIcon: { fontSize: 15 },
  categoryDropdownLabel: { fontFamily: fonts.bodyBold, fontSize: 13.5, color: colors.ink },
  categoryDropdownCount: { fontFamily: fonts.mono, fontSize: 11.5, color: colors.inkSoft },
  categoryDropdownChevron: { fontFamily: fonts.bodyBold, fontSize: 12, color: colors.inkSoft },
  categoryMenu: {
    backgroundColor: colors.card,
    borderWidth: 1.5,
    borderColor: colors.line,
    borderRadius: 20,
    overflow: 'hidden',
  },
  categoryMenuItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderBottomWidth: 1,
    borderBottomColor: colors.line,
  },
  categoryMenuItemLast: { borderBottomWidth: 0 },
  categoryMenuItemSelected: { backgroundColor: colors.selectedBg },
  categoryMenuIcon: { fontSize: 16 },
  categoryMenuLabel: { flex: 1, fontFamily: fonts.bodySemiBold, fontSize: 13.5, color: colors.ink },
  categoryMenuLabelSelected: { flex: 1, fontFamily: fonts.bodyBold, fontSize: 13.5, color: colors.mossGreen },
  categoryMenuCount: { fontFamily: fonts.mono, fontSize: 11.5, color: colors.inkSoft },
  categoryMenuCheck: { fontFamily: fonts.bodyBold, fontSize: 14, color: colors.mossGreen },
  categoryEmptyCard: {
    backgroundColor: colors.card,
    borderWidth: 1.5,
    borderColor: colors.line,
    borderRadius: 20,
    padding: 14,
  },
  categoryEmptyText: { fontFamily: fonts.body, fontSize: 12.5, lineHeight: 18, color: colors.inkSoft },
  cropCard: {
    backgroundColor: colors.card,
    borderWidth: 1.5,
    borderColor: colors.line,
    borderRadius: radius.xl,
    padding: 15,
    gap: 11,
    position: 'relative',
  },
  removeButton: {
    position: 'absolute',
    top: -8,
    right: -8,
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: colors.card,
    borderWidth: 1.5,
    borderColor: colors.line,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 1,
  },
  removeButtonText: { fontSize: 11, color: colors.inkSoft, fontFamily: fonts.bodyBold },
  cropHeadRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  cropIconWrap: {
    width: 42,
    height: 42,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cropIconText: { fontSize: 20 },
  cropHeadText: { flex: 1, minWidth: 0 },
  cropName: { fontFamily: fonts.bodyBold, fontSize: 15, color: colors.ink },
  cropStage: { fontFamily: fonts.body, fontSize: 11.5, color: colors.inkSoft, marginTop: 2 },
  chevron: { fontFamily: fonts.body, fontSize: 15, color: colors.inkSoft },
  seasonTrack: {
    height: 8,
    borderRadius: 5,
    backgroundColor: colors.seasonTrack,
    position: 'relative',
    overflow: 'hidden',
  },
  seasonSeg: { position: 'absolute', top: 0, bottom: 0 },
  seasonSow: { left: 0, backgroundColor: colors.mossGreen, opacity: 0.4 },
  seasonGrow: { backgroundColor: colors.mossGreen },
  seasonHarvest: { backgroundColor: colors.mustard },
  seasonLabels: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 5 },
  seasonLabel: { fontFamily: fonts.mono, fontSize: 10, color: colors.inkSoft },
  seasonLabelPlantedRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  editPlantedLink: {
    fontFamily: fonts.bodyBold,
    fontSize: 9.5,
    letterSpacing: 0.3,
    color: colors.mossGreen,
  },
  editPlantedPanel: { marginTop: 10, gap: 7 },
  bucketPrompt: {
    fontFamily: fonts.bodySemiBold,
    fontSize: 11,
    letterSpacing: 0.3,
    color: colors.inkSoft,
  },
  pillRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 5 },
  pill: {
    backgroundColor: colors.card,
    borderWidth: 1.5,
    borderColor: colors.line,
    borderRadius: radius.pill,
    paddingVertical: 7,
    paddingHorizontal: 10,
  },
  pillSelected: { backgroundColor: colors.pine, borderColor: colors.pine },
  pillText: { fontFamily: fonts.bodySemiBold, fontSize: 12, color: colors.ink },
  pillTextSelected: { fontFamily: fonts.bodySemiBold, fontSize: 12, color: colors.onPine },
  nextStrip: {
    flexDirection: 'row',
    gap: 9,
    alignItems: 'flex-start',
    backgroundColor: colors.paper,
    borderRadius: 12,
    padding: 11,
  },
  nextIcon: { fontSize: 13 },
  nextText: { flex: 1, fontFamily: fonts.body, fontSize: 11.5, lineHeight: 17, color: colors.ink },
  nextBold: { fontFamily: fonts.bodyBold },
  markPlantedButton: {
    backgroundColor: colors.selectedBg,
    borderWidth: 1.5,
    borderColor: colors.mossGreen,
    borderRadius: 12,
    paddingVertical: 10,
    alignItems: 'center',
  },
  markPlantedButtonText: { fontFamily: fonts.bodyBold, fontSize: 12.5, color: colors.mossGreen },
  addCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
    backgroundColor: colors.card,
    borderWidth: 1.5,
    borderColor: colors.line,
    borderStyle: 'dashed',
    borderRadius: 20,
    padding: 13,
  },
  addIconWrap: {
    width: 26,
    height: 26,
    borderRadius: 9,
    backgroundColor: colors.selectedBg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  addIconText: { fontFamily: fonts.bodyBold, fontSize: 15, color: colors.mossGreen },
  addTitle: { fontFamily: fonts.bodyBold, fontSize: 13, color: colors.ink },
  logRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: colors.card,
    borderWidth: 1.5,
    borderColor: colors.line,
    borderRadius: 20,
    padding: 12,
    marginBottom: 4,
  },
  logIconWrap: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: colors.mustard,
    alignItems: 'center',
    justifyContent: 'center',
  },
  logIconText: { fontSize: 15 },
  logTitle: { fontFamily: fonts.bodyBold, fontSize: 12.5, color: colors.ink },
  logSub: { fontFamily: fonts.body, fontSize: 11.5, color: colors.inkSoft, marginTop: 2 },
});
