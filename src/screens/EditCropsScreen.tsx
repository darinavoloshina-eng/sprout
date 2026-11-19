// EditCropsScreen.tsx
// Lightweight add/remove-crop editor reached from My Garden's "+ Add a
// crop" card and Settings' "Crops" row. Deliberately NOT the onboarding
// wizard: no location/space/save/email steps and no wizard chrome, and the
// tab bar stays visible throughout since this is a quick edit to an
// existing garden, not first-run setup. Every toggle already autosaves
// immediately (same pattern as My Garden's remove-crop and Settings'
// watering fields) — the Save button below doesn't do any extra writing,
// it's a confirmation step so the user sees their picks actually stuck
// before leaving, then takes them back where they came from.
//
// Selecting and configuring a crop used to be two disconnected steps: tap
// it in the grid, then scroll down to a separate "when did you plant
// these?" section to find that same crop again and set its stage — easy to
// lose track of once more than a couple crops were selected. A selected
// crop's card now expands in place (still inside the same wrapping grid,
// it just claims the full row instead of a half-width tile) to show its
// planted-stage picker immediately, right where it was tapped.
//
// Free used to mean four specific named crops (tomatoes, cucumbers,
// lettuce, carrots) and nothing else was even visible. It's a count now,
// not a list: every crop in every category is browsable for free, and the
// FREE_CROP_LIMIT'th + 1 pick is what actually opens the paywall (see
// atFreeLimit/toggleCrop below). FREE_CROPS/PRO_CROPS below just seed the
// combined catalog at this point — they no longer gate visibility.

import React, { useEffect, useRef, useState } from 'react';
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { CropKey } from '../engines/scheduleEngine';
import { PlantedBackdate } from '../engines/alertsEngine';
import { GardenProfile } from '../types';
import { colors, fonts, radius, space } from '../theme';
import { LineIcon } from '../components/icons';
import { CROP_CATEGORY, CropCategory, cropLabel, FREE_CROP_LIMIT, isOfferedCategory, isOfferedCrop, plantedBucketsFor } from '../cropMeta';
import { saveProfile } from '../api/storage';
import { assumedPlantedDateForBucket, effectiveBackdate, effectiveBucket, markPlanted } from '../engines/taskEngine';
import { confirmPlanting } from '../components/confirmPlanting';
import { CropIcon, TabBar, TabKey } from '../components/ui';
import { SuggestionsList } from '../components/Suggestions';
import { suggestCrops } from '../engines/suggestions';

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



const CATEGORY_OPTIONS: { key: CropCategory | 'all'; label: string; icon: string }[] = [
  { key: 'all', label: 'All crops', icon: '🌱' },
  { key: 'vegetable', label: 'Vegetables', icon: '🥕' },
  { key: 'fruit', label: 'Fruit', icon: '🍓' },
  { key: 'herb', label: 'Herbs', icon: '🌿' },
  { key: 'flower', label: 'Flowers', icon: '🌻' },
  { key: 'tree', label: 'Trees', icon: '🌳' },
];

export interface EditCropsScreenProps {
  profile: GardenProfile;
  onProfileChange: (p: GardenProfile) => void;
  onBack: () => void;
  onOpenPaywall: () => void;
  activeTab: TabKey;
  onTabPress?: (tab: TabKey) => void;
  /** Which category to open on, e.g. Trees when arriving from My Garden's
   * Trees filter. Defaults to All crops. */
  initialCategory?: CropCategory | 'all';
}

export default function EditCropsScreen({
  profile,
  onProfileChange,
  onBack,
  onOpenPaywall,
  activeTab,
  onTabPress,
  initialCategory,
}: EditCropsScreenProps) {
  function updateProfile(patch: Partial<GardenProfile>) {
    const updated: GardenProfile = { ...profile, ...patch };
    onProfileChange(updated);
    saveProfile(updated).catch(() => {});
  }

  const selectedCount = profile.crops.filter((c) => c !== 'other').length;
  const atFreeLimit = !profile.isPro && selectedCount >= FREE_CROP_LIMIT;

  // `bucket`: suggestions add crops as not-planted-yet; a tap in the
  // catalog keeps assuming it's already in the ground.
  // A short "✓ Kale added" at the bottom, so it's obvious a tap stuck.
  const [toast, setToast] = useState<string | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  function showToast(text: string) {
    setToast(text);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), 1800);
  }
  useEffect(() => () => {
    if (toastTimer.current) clearTimeout(toastTimer.current);
  }, []);

  function toggleCrop(c: CropKey, bucket: PlantedBackdate = 'w2') {
    if (profile.crops.includes(c)) {
      const { [c]: _removed, ...plantedWeeks } = profile.plantedWeeks;
      updateProfile({ crops: profile.crops.filter((x) => x !== c), plantedWeeks });
      showToast(`${cropLabel(c)} removed`);
      return;
    }
    // Free is a count, not a fixed list — picking a 5th crop from
    // anywhere in the catalog is what actually needs Pro, so this is
    // where that gate lives now instead of on category visibility.
    if (atFreeLimit) {
      onOpenPaywall();
      return;
    }
    // A planted pick gets its best-guess date now, so the season check
    // (and feeding) can judge it, and a summer crop added out of season
    // gets the same heads-up as picking a date does.
    const assumed = assumedPlantedDateForBucket(bucket);
    const add = (b: PlantedBackdate, date: string | null) => {
      updateProfile({
        crops: [...profile.crops, c],
        plantedWeeks: { ...profile.plantedWeeks, [c]: b },
        ...(date ? { plantedDates: { ...profile.plantedDates, [c]: date } } : {}),
      });
      showToast(`✓ ${cropLabel(c)} added to your garden`);
    };
    if (!assumed) {
      add(bucket, null);
      return;
    }
    confirmPlanting(profile, c, new Date(assumed), () => add(bucket, assumed), () => add('w0', null));
  }

  function planForSpring(c: CropKey) {
    const plantedDates = { ...profile.plantedDates };
    delete plantedDates[c];
    updateProfile({ plantedWeeks: { ...profile.plantedWeeks, [c]: 'w0' }, plantedDates });
  }

  function setPlantedWeek(c: CropKey, bucket: PlantedBackdate) {
    const assumed = assumedPlantedDateForBucket(bucket);
    if (assumed) {
      confirmPlanting(profile, c, new Date(assumed), () => applyPlantedWeek(c, bucket), () => planForSpring(c));
    } else {
      applyPlantedWeek(c, bucket);
    }
  }

  function applyPlantedWeek(c: CropKey, bucket: PlantedBackdate) {
    // A manual backdate pill is a deliberate correction, so it always wins
    // over whatever exact date was tracked before — but rather than
    // clearing that date outright, it's replaced with a fresh best-guess
    // for the new bucket (see assumedPlantedDateForBucket) so succession
    // and feed reminders still have something to anchor to.
    const assumedDate = assumedPlantedDateForBucket(bucket);
    const plantedDates = { ...profile.plantedDates };
    if (assumedDate) plantedDates[c] = assumedDate;
    else delete plantedDates[c];
    updateProfile({ plantedWeeks: { ...profile.plantedWeeks, [c]: bucket }, plantedDates });
  }

  function handleMarkPlanted(c: CropKey) {
    confirmPlanting(
      profile,
      c,
      new Date(),
      () => {
        const updated = markPlanted(profile, c);
        onProfileChange(updated);
        saveProfile(updated).catch(() => {});
      },
      () => planForSpring(c)
    );
  }


  // 'All crops' by default; My Garden's category (e.g. Trees) when it opened from there.
  const [category, setCategory] = useState<CropCategory | 'all'>(initialCategory ?? 'all');
  const [categoryMenuOpen, setCategoryMenuOpen] = useState(false);
  const categoryOptions = CATEGORY_OPTIONS.filter((o) => o.key === 'all' || isOfferedCategory(o.key, profile.crops));
  const activeCategoryOption = CATEGORY_OPTIONS.find((o) => o.key === category)!;
  // With free slots left (and no category asked for), open on what grows
  // well here right now, like setup does: most people adding a crop
  // aren't sure what. A full garden opens on its crops, to swap or edit.
  const openOnSuggestions = (!initialCategory || initialCategory === 'all') && !!profile.frostDates && (profile.isPro || !atFreeLimit);
  const [showSuggestions, setShowSuggestions] = useState(openOnSuggestions);
  // Computed once per open, so a crop doesn't vanish from the list the
  // moment it's added (it shows as "✓ Added" instead).
  const [suggestions, setSuggestions] = useState<ReturnType<typeof suggestCrops>>(() =>
    openOnSuggestions ? suggestCrops(profile.frostDates, profile.crops) : null
  );
  function toggleSuggestions() {
    if (!showSuggestions) setSuggestions(suggestCrops(profile.frostDates, profile.crops));
    setShowSuggestions((v) => !v);
  }

  const [justSaved, setJustSaved] = useState(false);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (saveTimer.current) clearTimeout(saveTimer.current);
    };
  }, []);

  function handleSavePress() {
    setJustSaved(true);
    saveTimer.current = setTimeout(onBack, 700);
  }

  // Everyone browses the full catalog now — free is a cap on how many
  // crops total, not which specific ones are visible. See atFreeLimit
  // above for where that cap actually bites.
  const visibleCrops = [...FREE_CROPS, ...PRO_CROPS]
    .filter((c) => (category === 'all' || CROP_CATEGORY[c] === category) && isOfferedCrop(c, profile.crops))
    .sort((a, b) => cropLabel(a).localeCompare(cropLabel(b)));

  const suggestToggle = (
    <TouchableOpacity style={styles.suggestToggle} onPress={toggleSuggestions} accessibilityRole="button">
      <Text style={styles.suggestIcon}>{showSuggestions ? '🔎' : '🌱'}</Text>
      <Text style={styles.suggestLabel}>
        {showSuggestions ? 'Know what you want? Browse all crops' : 'Not sure? See what grows well near you right now'}
      </Text>
      <Text style={styles.categoryDropdownChevron}>›</Text>
    </TouchableOpacity>
  );

  return (
    <View style={styles.screen}>
      <ScrollView style={styles.scroll} contentContainerStyle={styles.content}>
        {/* Opened on the suggestions and then browsed: Back returns to them first. */}
        <TouchableOpacity
          onPress={() => (openOnSuggestions && !showSuggestions ? setShowSuggestions(true) : onBack())}
          accessibilityRole="button"
          style={styles.topRow}
        >
          <Text style={styles.back}>‹ Back</Text>
        </TouchableOpacity>
        <Text style={styles.title}>Crops</Text>
        <Text style={styles.sub}>
          {showSuggestions && profile.location
            ? `Here's what grows well near ${profile.location.label} right now. Add one, or browse everything.`
            : 'Tap a crop to add it, then set when you planted it.'}
        </Text>
        {!profile.isPro ? (
          <Text style={styles.freeCountText}>
            {selectedCount === 0
              ? `Start with up to ${FREE_CROP_LIMIT}. You can change them anytime.`
              : `${selectedCount} of ${FREE_CROP_LIMIT} picked · change them anytime`}
          </Text>
        ) : null}

        {!showSuggestions ? suggestToggle : null}
        {showSuggestions ? (
          <View style={styles.suggestPanel}>
            {suggestions ? (
              <SuggestionsList
                suggestions={suggestions}
                isAdded={(c) => profile.crops.includes(c)}
                onToggle={(c) => toggleCrop(c, 'w0')}
              />
            ) : (
              <Text style={styles.sub}>
                {profile.location
                  ? 'Still looking up the frost history for your location. Try again in a moment.'
                  : 'Add your location in Settings to see what grows well where you live.'}
              </Text>
            )}
          </View>
        ) : null}
        {showSuggestions ? suggestToggle : null}

        <TouchableOpacity
          style={[styles.categoryDropdown, showSuggestions && styles.hidden]}
          onPress={() => setCategoryMenuOpen((o) => !o)}
          accessibilityRole="button"
          accessibilityLabel={`Category: ${activeCategoryOption.label}`}
        >
          <Text style={styles.categoryDropdownIcon}>{activeCategoryOption.icon}</Text>
          <Text style={styles.categoryDropdownLabel}>{activeCategoryOption.label}</Text>
          <Text style={styles.categoryDropdownChevron}>{categoryMenuOpen ? '▴' : '▾'}</Text>
        </TouchableOpacity>

        {categoryMenuOpen && !showSuggestions ? (
          <View style={styles.categoryMenu}>
            {categoryOptions.map((opt, i) => {
              const sel = opt.key === category;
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
                  <Text style={sel ? styles.categoryMenuLabelSelected : styles.categoryMenuLabel}>{opt.label}</Text>
                  {sel ? <Text style={styles.categoryMenuCheck}>✓</Text> : null}
                </TouchableOpacity>
              );
            })}
          </View>
        ) : null}

        <View style={[styles.cropGrid, showSuggestions && styles.hidden]}>
          {visibleCrops.map((c) => {
            const selected = profile.crops.includes(c);

            if (!selected) {
              return (
                <TouchableOpacity
                  key={c}
                  style={[styles.cropCard, atFreeLimit && styles.cropCardLocked]}
                  onPress={() => toggleCrop(c)}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: false, disabled: atFreeLimit }}
                >
                  <CropIcon crop={c} size={23} />
                  <Text style={styles.cropLabel}>
                    {cropLabel(c)}
                    {atFreeLimit ? ' 🔒' : ''}
                  </Text>
                </TouchableOpacity>
              );
            }

            return (
              <View key={c} style={styles.cropCardExpanded}>
                <TouchableOpacity
                  style={styles.cropCardExpandedHeader}
                  onPress={() => toggleCrop(c)}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: true }}
                >
                  <CropIcon crop={c} size={22} />
                  <Text style={styles.cropLabelExpanded}>{cropLabel(c)}</Text>
                  <View style={styles.cropCheck}>
                    <Text style={styles.cropCheckText}>✓</Text>
                  </View>
                </TouchableOpacity>

                <Text style={styles.bucketPrompt}>When did you plant it?</Text>
                <View style={styles.pillRow}>
                  {plantedBucketsFor(c).map((b) => {
                    const sel = effectiveBackdate(profile, c) === b.key;
                    return (
                      <TouchableOpacity
                        key={b.key}
                        style={[styles.pill, sel && styles.pillSelected]}
                        onPress={() => setPlantedWeek(c, b.key)}
                        accessibilityRole="radio"
                        accessibilityState={{ selected: sel }}
                      >
                        <Text style={sel ? styles.pillTextSelected : styles.pillText}>{b.label}</Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>

                {effectiveBucket(profile, c) === 'w0' ? (
                  <TouchableOpacity
                    style={styles.markPlantedButton}
                    onPress={() => handleMarkPlanted(c)}
                    accessibilityRole="button"
                    accessibilityLabel={`Mark ${cropLabel(c)} as planted today`}
                  >
                    <Text style={styles.markPlantedButtonText}>Just planted it? ✓ Mark as planted today</Text>
                  </TouchableOpacity>
                ) : null}
              </View>
            );
          })}
        </View>

        {!profile.isPro ? (
          <TouchableOpacity style={styles.proBanner} onPress={onOpenPaywall} accessibilityRole="button">
            <View style={styles.proBannerIconWrap}>
              <LineIcon name="lock" size={19} color={colors.ink} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.proBannerTitle}>Grow more than {FREE_CROP_LIMIT} crops</Text>
              <Text style={styles.proBannerSub}>Grow every crop you want · $2.99/mo</Text>
            </View>
            <View style={styles.proBannerCta}>
              <Text style={styles.proBannerCtaText}>Try free</Text>
            </View>
          </TouchableOpacity>
        ) : null}

      </ScrollView>

      {/* Pinned above the tab bar, so it's always in reach: every tap
          already saves, this just confirms and goes back. */}
      <View style={styles.doneBar}>
        {toast ? (
          <View style={styles.toast} pointerEvents="none">
            <Text style={styles.toastText}>{toast}</Text>
          </View>
        ) : null}
        <TouchableOpacity
          style={[styles.saveButton, justSaved && styles.saveButtonSaved]}
          onPress={handleSavePress}
          disabled={justSaved}
          accessibilityRole="button"
        >
          <Text style={styles.saveButtonText}>
            {justSaved ? 'Saved ✓' : `Done · ${selectedCount} ${selectedCount === 1 ? 'crop' : 'crops'} in your garden`}
          </Text>
        </TouchableOpacity>
      </View>

      <TabBar active={activeTab} onPress={onTabPress} />
    </View>
  );
}

const styles = StyleSheet.create({
  // The suggestions view replaces the full catalog until "See all crops".
  hidden: { display: 'none' },
  screen: { flex: 1, backgroundColor: colors.paper },
  scroll: { flex: 1 },
  content: {
    paddingHorizontal: space.xl,
    paddingTop: space.md,
    paddingBottom: space.xl,
  },
  topRow: { minHeight: 20, marginBottom: space.xs, justifyContent: 'center', alignSelf: 'flex-start' },
  back: { fontFamily: fonts.body, fontSize: 13, color: colors.inkSoft },
  title: { fontFamily: fonts.heading, fontSize: 24, lineHeight: 26, color: colors.pine, marginTop: 4 },
  sub: { fontFamily: fonts.body, fontSize: 13.5, lineHeight: 20, color: colors.inkSoft, marginTop: 4, marginBottom: 8 },
  suggestToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: colors.selectedBg,
    borderWidth: 1.5,
    borderColor: colors.mossGreen,
    borderRadius: radius.lg,
    paddingVertical: 12,
    paddingHorizontal: 14,
    marginTop: space.sm,
    marginBottom: space.md,
  },
  suggestIcon: { fontSize: 18 },
  suggestLabel: { flex: 1, fontFamily: fonts.bodySemiBold, fontSize: 13.5, lineHeight: 18, color: colors.pine },
  suggestPanel: { marginBottom: space.lg },
  freeCountText: {
    fontFamily: fonts.bodySemiBold,
    fontSize: 11.5,
    letterSpacing: 0.2,
    color: colors.mossGreen,
    marginBottom: 16,
  },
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
    marginBottom: 10,
  },
  categoryDropdownIcon: { fontSize: 15 },
  categoryDropdownLabel: { fontFamily: fonts.bodyBold, fontSize: 13.5, color: colors.ink },
  categoryDropdownChevron: { fontFamily: fonts.bodyBold, fontSize: 12, color: colors.inkSoft },
  categoryMenu: {
    backgroundColor: colors.card,
    borderWidth: 1.5,
    borderColor: colors.line,
    borderRadius: 20,
    marginTop: -4,
    marginBottom: 10,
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
  categoryMenuItemSelected: { backgroundColor: colors.selectedBg },
  categoryMenuItemLast: { borderBottomWidth: 0 },
  categoryMenuIcon: { fontSize: 16 },
  categoryMenuLabel: { flex: 1, fontFamily: fonts.bodySemiBold, fontSize: 13.5, color: colors.ink },
  categoryMenuLabelSelected: { flex: 1, fontFamily: fonts.bodyBold, fontSize: 13.5, color: colors.mossGreen },
  categoryMenuCheck: { fontFamily: fonts.bodyBold, fontSize: 14, color: colors.mossGreen },
  cropGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  cropCard: {
    width: '47%',
    backgroundColor: colors.card,
    borderWidth: 1.5,
    borderColor: colors.line,
    borderRadius: 20,
    paddingVertical: 14,
    paddingHorizontal: 12,
    alignItems: 'center',
    gap: 7,
  },
  cropCardLocked: { opacity: 0.55 },
  cropLabel: { fontFamily: fonts.bodyBold, fontSize: 13, color: colors.ink },
  cropCardExpanded: {
    width: '100%',
    backgroundColor: colors.selectedBg,
    borderWidth: 1.5,
    borderColor: colors.mossGreen,
    borderRadius: 20,
    padding: 13,
    gap: 10,
  },
  cropCardExpandedHeader: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  cropLabelExpanded: { flex: 1, fontFamily: fonts.bodyBold, fontSize: 14, color: colors.ink },
  cropCheck: {
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: colors.mossGreen,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cropCheckText: { color: colors.onPine, fontFamily: fonts.bodyBold, fontSize: 11 },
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
  markPlantedButton: {
    backgroundColor: colors.card,
    borderWidth: 1.5,
    borderColor: colors.mossGreen,
    borderRadius: 12,
    paddingVertical: 10,
    alignItems: 'center',
  },
  markPlantedButtonText: { fontFamily: fonts.bodyBold, fontSize: 12.5, color: colors.mossGreen },
  proBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: colors.pine,
    borderRadius: 20,
    padding: 14,
    marginTop: 20,
  },
  proBannerIconWrap: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: colors.mustard,
    alignItems: 'center',
    justifyContent: 'center',
  },
  proBannerIcon: { fontSize: 16 },
  proBannerTitle: { fontFamily: fonts.bodyBold, fontSize: 13, color: colors.onPine },
  proBannerSub: { fontFamily: fonts.body, fontSize: 11.5, color: colors.pineFoot, marginTop: 2 },
  proBannerCta: { backgroundColor: colors.mustard, borderRadius: radius.pill, paddingVertical: 8, paddingHorizontal: 12 },
  proBannerCtaText: { fontFamily: fonts.bodyBold, fontSize: 12, color: colors.ink },
  doneBar: {
    paddingHorizontal: space.xl,
    paddingTop: 10,
    paddingBottom: 10,
    backgroundColor: colors.paper,
    borderTopWidth: 1,
    borderTopColor: colors.line,
  },
  toast: {
    position: 'absolute',
    bottom: '100%',
    left: space.xl,
    right: space.xl,
    marginBottom: 10,
    alignItems: 'center',
  },
  toastText: {
    backgroundColor: colors.ink,
    color: colors.paper,
    fontFamily: fonts.bodySemiBold,
    fontSize: 13.5,
    paddingVertical: 10,
    paddingHorizontal: 18,
    borderRadius: 999,
    overflow: 'hidden',
  },
  saveButton: {
    backgroundColor: colors.pine,
    borderRadius: radius.xl,
    padding: 15,
    alignItems: 'center',
  },
  saveButtonSaved: { backgroundColor: colors.mossGreen },
  saveButtonText: { fontFamily: fonts.bodyBold, fontSize: 15, color: colors.onPine },
});
