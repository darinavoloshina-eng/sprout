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
import { colors, fonts, radius, page, space } from '../theme';
import { isPerennial } from '../engines/recipeEngine';
import { GlyphIcon, LineIcon } from '../components/icons';
import { CROP_CATEGORY, CropCategory, cropLabel, isOfferedCategory, isOfferedCrop, plantedBucketsFor } from '../cropMeta';
import { PlantedBackdate } from '../engines/alertsEngine';
import { BUCKET_LABEL, SEASON_SHAPE } from '../plantStageContent';
import { plantingGuidanceFor } from '../engines/plantingGuide';
import { confirmPlanting } from '../components/confirmPlanting';
import { confirmRemoveCrop } from '../components/confirmRemoveCrop';
import {
  assumedPlantedDateForBucket,
  effectiveBackdate,
  effectiveBucket,
  markPlanted,
  plantedAgoLabel,
} from '../engines/taskEngine';
import { formatWeightLbs, UnitSystem } from '../utils/units';
import { saveProfile } from '../api/storage';
import { CropIcon, IconCircle, ScreenHeader, TabBar, TabKey, PillButton } from '../components/ui';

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
  /** Takes the crop off My Garden, from its Edit panel. Asks first. */
  onRemoveCrop: (crop: CropKey) => void;
  onOpenLog: () => void;
  /** Seed starting 101 and Soil 101, from the Guides list. */
  onOpenSeedGuide: () => void;
  onOpenSoilGuide: () => void;
  activeTab?: TabKey;
  onTabPress?: (tab: TabKey) => void;
}

export default function MyGardenScreen({
  profile,
  onProfileChange,
  onOpenCrop,
  onAddCrop,
  onRemoveCrop,
  onOpenLog,
  onOpenSeedGuide,
  onOpenSoilGuide,
  activeTab = 'garden',
  onTabPress,
}: MyGardenScreenProps) {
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
  // How far right the time choices reach, so Done lines up with their edge.
  const [pillsRight, setPillsRight] = useState(0);
  function openEdit(crop: CropKey) {
    setPillsRight(0);
    setEditingPlantedFor(crop);
  }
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
  const pickCount = (profile.harvests ?? []).filter((h) => new Date(h.dateISO).getFullYear() === new Date().getFullYear()).length;

  return (
    <View style={styles.screen}>
      <ScrollView style={styles.scroll} contentContainerStyle={styles.content}>
        <ScreenHeader
          eyebrow={profile.location?.label ? `${profile.location.label} · ${crops.length} ${crops.length === 1 ? 'crop' : 'crops'}` : 'Garden'}
          title="My Garden"
        />

        {/* Both how-to guides, above the crops so a long list never buries
            them (TestFlight note 2026-12-04). */}
        <View style={styles.guideButtons}>
          <PillButton label="Seed starting 101" icon="sprout" small onPress={onOpenSeedGuide} style={styles.guideButton} />
          <PillButton label="Soil building 101" icon="shovel" small onPress={onOpenSoilGuide} style={styles.guideButton} />
        </View>

        {crops.length > 0 ? (
          <TouchableOpacity
            style={styles.categoryDropdown}
            onPress={() => setCategoryMenuOpen((o) => !o)}
            accessibilityRole="button"
            accessibilityLabel={`Category: ${activeCategoryOption.label}`}
          >
            <GlyphIcon glyph={activeCategoryOption.icon} size={18} color={colors.pine} />
            <Text style={styles.categoryDropdownLabel}>
              {activeCategoryOption.key === 'all' ? 'All crops' : activeCategoryOption.label} · {visibleCrops.length}
            </Text>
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
                  style={[styles.categoryMenuItem, i > 0 && styles.divider, sel && styles.categoryMenuItemSelected]}
                  onPress={() => {
                    setCategory(opt.key);
                    setCategoryMenuOpen(false);
                  }}
                  accessibilityRole="menuitem"
                  accessibilityState={{ selected: sel }}
                >
                  <GlyphIcon glyph={opt.icon} size={18} color={colors.pine} />
                  <Text style={sel ? styles.categoryMenuLabelSelected : styles.categoryMenuLabel}>{opt.label}</Text>
                  <Text style={styles.categoryMenuCount}>{count}</Text>
                  {sel ? <LineIcon name="check" size={16} color={colors.pine} strokeWidth={2.4} /> : null}
                </TouchableOpacity>
              );
            })}
          </View>
        ) : null}

        <View style={styles.listCard}>
          {missingCrops.length > 0 ? (
            <TouchableOpacity style={styles.row} onPress={() => onAddCrop(category)} accessibilityRole="button">
              <IconCircle name="plus" size={42} bg={colors.pine} color={colors.onPine} />
              <Text style={styles.addTitle}>Add a crop</Text>
              <Text style={styles.chevronPine}>›</Text>
            </TouchableOpacity>
          ) : null}

          {crops.length > 0 && visibleCrops.length === 0 ? (
            <Text style={[styles.emptyText, missingCrops.length > 0 && styles.divider]}>
              No {activeCategoryOption.label.toLowerCase()} in your garden yet.
            </Text>
          ) : null}

          {visibleCrops.map((crop, i) => {
            const bucket = effectiveBucket(profile, crop);
            const notPlanted = bucket === 'w0';
            const guidance = notPlanted ? plantingGuidanceFor(crop, profile.frostDates) : null;
            const shape = SEASON_SHAPE[crop];
            const agoLabel = plantedAgoLabel(profile, crop) ?? BUCKET_LABEL[effectiveBackdate(profile, crop)];
            const progress = notPlanted ? 0 : seasonProgress(profile, crop, shape?.weeks);
            const meta = [
              notPlanted ? guidance!.headline : `Planted ${agoLabel}`,
              // A season length only means something for a crop that's growing
              // toward one harvest, not a bush that stays for years.
              !notPlanted && shape && !isPerennial(crop) ? `${shape.weeks}-week season` : null,
            ]
              .filter(Boolean)
              .join(' · ');
            const editing = editingPlantedFor === crop;
            return (
              <View key={crop} style={(i > 0 || missingCrops.length > 0) && styles.divider}>
                <TouchableOpacity style={styles.row} onPress={() => onOpenCrop(crop)} accessibilityRole="button">
                  <CropIcon crop={crop} size={32} />
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <View style={styles.metaRow}>
                      <Text style={styles.cropName}>{cropLabel(crop)}</Text>
                      {!editing ? (
                        <TouchableOpacity
                          onPress={() => openEdit(crop)}
                          accessibilityRole="button"
                          accessibilityLabel={`Edit ${cropLabel(crop)}`}
                          hitSlop={{ top: 8, bottom: 8, left: 6, right: 8 }}
                        >
                          <Text style={styles.editLinkText}>Edit</Text>
                        </TouchableOpacity>
                      ) : null}
                    </View>
                    <Text style={styles.cropMeta}>{meta}</Text>
                    {!notPlanted && !isPerennial(crop) ? (
                      <View style={styles.track}>
                        <View style={[styles.trackFill, { width: `${Math.round(progress * 100)}%` }]} />
                      </View>
                    ) : null}
                  </View>
                  <Text style={styles.chevron}>›</Text>
                </TouchableOpacity>

                {notPlanted || editing ? (
                  <View style={styles.plantedPanel}>
                    <Text style={styles.plantedPrompt}>When did you plant it?</Text>
                    <View style={styles.pillRow}>
                      {notPlanted && !editing ? (
                        <>
                          <TouchableOpacity
                            style={[styles.pill, styles.pillSelected]}
                            onPress={() => handleMarkPlanted(crop)}
                            accessibilityRole="button"
                            accessibilityLabel={`Mark ${cropLabel(crop)} as planted today`}
                          >
                            <LineIcon name="check" size={14} color={colors.onPine} strokeWidth={2.4} />
                            <Text style={styles.pillTextSelected}>Mark as planted today</Text>
                          </TouchableOpacity>
                          <TouchableOpacity style={styles.pill} onPress={() => openEdit(crop)} accessibilityRole="button">
                            <Text style={styles.pillText}>Earlier</Text>
                          </TouchableOpacity>
                        </>
                      ) : (
                        <>
                          {plantedBucketsFor(crop)
                            .filter((b) => b.key !== 'w0')
                            .map((b) => {
                              const sel = !notPlanted && effectiveBackdate(profile, crop) === b.key;
                              return (
                                <TouchableOpacity
                                  key={b.key}
                                  onLayout={(e) => {
                                    const { x, width } = e.nativeEvent.layout;
                                    setPillsRight((right) => Math.max(right, x + width));
                                  }}
                                  style={[styles.pill, sel && styles.pillSelected]}
                                  onPress={() => {
                                    setPlantedWeek(crop, b.key);
                                    setEditingPlantedFor(null);
                                  }}
                                  accessibilityRole="radio"
                                  accessibilityState={{ selected: sel }}
                                >
                                  <Text style={sel ? styles.pillTextSelected : styles.pillText}>{b.label}</Text>
                                </TouchableOpacity>
                              );
                            })}
                        </>
                      )}
                    </View>
                    {editing ? (
                      <View style={[styles.editFoot, pillsRight > 0 && { width: pillsRight }]}>
                        <TouchableOpacity
                          onPress={() =>
                            confirmRemoveCrop(cropLabel(crop), () => {
                              setEditingPlantedFor(null);
                              onRemoveCrop(crop);
                            })
                          }
                          style={styles.pillLink}
                          accessibilityRole="button"
                          accessibilityLabel={`Remove ${cropLabel(crop)} from my garden`}
                        >
                          <Text style={styles.removeText}>Remove from my garden</Text>
                        </TouchableOpacity>
                        <TouchableOpacity style={styles.pillLink} onPress={() => setEditingPlantedFor(null)} accessibilityRole="button">
                          <Text style={styles.pillLinkText}>Done</Text>
                        </TouchableOpacity>
                      </View>
                    ) : null}
                  </View>
                ) : null}
              </View>
            );
          })}
        </View>

        <TouchableOpacity style={styles.logCard} onPress={onOpenLog} accessibilityRole="button">
          <IconCircle name="basket" size={42} bg={colors.card} color={colors.ink} />
          <View style={{ flex: 1 }}>
            <Text style={styles.logTitle}>Harvest log</Text>
            <Text style={styles.logSub}>
              {pickCount > 0
                ? `${pickCount} ${pickCount === 1 ? 'pick' : 'picks'} this season · ${formatWeightLbs(totalLbs, units)}`
                : 'Nothing logged yet'}
            </Text>
          </View>
          <Text style={styles.chevronInk}>›</Text>
        </TouchableOpacity>
      </ScrollView>

      <TabBar active={activeTab} onPress={onTabPress} />
    </View>
  );
}

/** How far along its season a planted crop is, 0 to 1, from its planted
 * date (or the best guess for its "planted when" pick) and the crop's
 * season length. Full once it's into harvest time. */
function seasonProgress(profile: GardenProfile, crop: CropKey, weeks: number | undefined): number {
  if (effectiveBucket(profile, crop) === 'w8') return 1;
  const planted = profile.plantedDates?.[crop] ?? assumedPlantedDateForBucket(effectiveBackdate(profile, crop));
  if (!planted || !weeks) return 0.1;
  const days = (Date.now() - new Date(planted).getTime()) / 86400000;
  return Math.max(0.04, Math.min(1, days / (weeks * 7)));
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.paper },
  scroll: { flex: 1 },
  content: { ...page },
  divider: { borderTopWidth: 1, borderTopColor: colors.line },
  categoryDropdown: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minHeight: 46,
    paddingHorizontal: 16,
    backgroundColor: colors.card,
    borderWidth: 1.5,
    borderColor: colors.line,
    borderRadius: radius.pill,
  },
  categoryDropdownLabel: { flex: 1, fontFamily: fonts.bodyBold, fontSize: 14.5, color: colors.ink },
  categoryDropdownChevron: { fontFamily: fonts.bodyBold, fontSize: 13, color: colors.inkSoft },
  categoryMenu: { backgroundColor: colors.card, borderRadius: 20, overflow: 'hidden' },
  categoryMenuItem: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, paddingHorizontal: 16 },
  categoryMenuItemSelected: { backgroundColor: colors.selectedBg },
  categoryMenuLabel: { flex: 1, fontFamily: fonts.bodySemiBold, fontSize: 14.5, color: colors.ink },
  categoryMenuLabelSelected: { flex: 1, fontFamily: fonts.bodyBold, fontSize: 14.5, color: colors.pine },
  categoryMenuCount: { fontFamily: fonts.bodySemiBold, fontSize: 13, color: colors.inkSoft },
  listCard: { backgroundColor: colors.card, borderRadius: 22, paddingHorizontal: 16 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12 },
  // Its own group: 24 above and below, like the page header.
  guideButtons: { flexDirection: 'row', gap: space.md, marginBottom: space.md },
  guideButton: { flex: 1, minHeight: 48, paddingHorizontal: space.sm },
  addTitle: { flex: 1, fontFamily: fonts.bodyBold, fontSize: 15.5, color: colors.pine },
  emptyText: { fontFamily: fonts.body, fontSize: 14, color: colors.inkSoft, paddingVertical: 16 },
  cropName: { fontFamily: fonts.bodyBold, fontSize: 15.5, color: colors.ink },
  cropMeta: { fontFamily: fonts.body, fontSize: 13, lineHeight: 18, color: colors.inkSoft, marginTop: 4 },
  track: { height: 6, borderRadius: 3, backgroundColor: colors.line, marginTop: 8, overflow: 'hidden' },
  trackFill: { height: 6, borderRadius: 3, backgroundColor: colors.pine },
  chevron: { fontFamily: fonts.body, fontSize: 22, color: colors.inkSoft },
  chevronPine: { fontFamily: fonts.body, fontSize: 22, color: colors.pine },
  chevronInk: { fontFamily: fonts.body, fontSize: 22, color: colors.ink },
  metaRow: { flexDirection: 'row', alignItems: 'baseline', gap: 12 },
  editLinkText: { fontFamily: fonts.bodyBold, fontSize: 13, color: colors.pine, textDecorationLine: 'underline' },
  plantedPanel: { marginLeft: 54, marginBottom: 12, backgroundColor: colors.paper, borderRadius: 14, padding: 12, gap: 8 },
  plantedPrompt: { fontFamily: fonts.bodyBold, fontSize: 13.5, color: colors.ink },
  pillRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderWidth: 1.5,
    borderColor: colors.ink,
    borderRadius: radius.pill,
    paddingVertical: 8,
    paddingHorizontal: 12,
  },
  pillSelected: { backgroundColor: colors.pine, borderColor: colors.pine },
  pillText: { fontFamily: fonts.bodyBold, fontSize: 12.5, color: colors.ink },
  pillTextSelected: { fontFamily: fonts.bodyBold, fontSize: 12.5, color: colors.onPine },
  editFoot: { flexDirection: 'row', justifyContent: 'space-between' },
  pillLink: { paddingVertical: 8 },
  removeText: { fontFamily: fonts.bodyBold, fontSize: 12.5, color: colors.clay },
  pillLinkText: { fontFamily: fonts.bodyBold, fontSize: 12.5, color: colors.pine, textDecorationLine: 'underline' },
  logCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: colors.mustard,
    borderRadius: 20,
    paddingVertical: 12,
    paddingHorizontal: 16,
  },
  logTitle: { fontFamily: fonts.bodyBold, fontSize: 15, color: colors.ink },
  logSub: { fontFamily: fonts.body, fontSize: 12.5, color: colors.sevFyiText, marginTop: 4 },
});
