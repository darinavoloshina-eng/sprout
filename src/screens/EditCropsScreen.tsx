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
import { ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { CropKey } from '../engines/scheduleEngine';
import { PlantedBackdate } from '../engines/alertsEngine';
import { GardenProfile } from '../types';
import { colors, fonts, radius, page } from '../theme';
import { GlyphIcon, LineIcon } from '../components/icons';
import { CROP_CATEGORY, CropCategory, cropLabel, FREE_CROP_LIMIT, isOfferedCategory, isOfferedCrop, plantedBucketsFor } from '../cropMeta';
import { saveProfile } from '../api/storage';
import { assumedPlantedDateForBucket, effectiveBackdate, effectiveBucket, markPlanted } from '../engines/taskEngine';
import { confirmPlanting } from '../components/confirmPlanting';
import { CropIcon, IconCircle, PillButton, ScreenHeader, TabBar, TabKey } from '../components/ui';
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
      showToast(`${cropLabel(c)} added to your garden`);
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

  // Everyone browses the full catalog now — free is a cap on how many
  // crops total, not which specific ones are visible. See atFreeLimit
  // above for where that cap actually bites.
  // Search (TestFlight note 2026-11-21: scrolling ~70 crops is slow). A
  // search looks through every crop, whatever category is picked.
  const [query, setQuery] = useState('');
  const q = query.trim().toLowerCase();
  const matchesQuery = (c: CropKey) => {
    if (!q) return true;
    const label = cropLabel(c).toLowerCase();
    return label.includes(q) || label.split(/\s+/).some((w) => w.startsWith(q)) || c.includes(q.replace(/\s+/g, ''));
  };
  const visibleCrops = [...FREE_CROPS, ...PRO_CROPS]
    .filter((c) => (q ? true : category === 'all' || CROP_CATEGORY[c] === category) && isOfferedCrop(c, profile.crops) && matchesQuery(c))
    .sort((a, b) => cropLabel(a).localeCompare(cropLabel(b)));

  const suggestToggle = (
    <TouchableOpacity style={styles.suggestToggle} onPress={toggleSuggestions} accessibilityRole="button">
      <View style={{ flex: 1 }}>
        <Text style={styles.suggestSmall}>{showSuggestions ? 'Know what you want?' : 'Not sure?'}</Text>
        <Text style={styles.suggestLabel}>
          {showSuggestions ? 'Browse all crops' : 'See what grows well near you right now'}
        </Text>
      </View>
      <Text style={styles.suggestChevron}>›</Text>
    </TouchableOpacity>
  );

  // The Pro callout: right under the count once a free garden is full (so
  // the locks have a reason next to them), otherwise further down.
  const proBanner = !profile.isPro ? (
    <TouchableOpacity style={styles.proBanner} onPress={onOpenPaywall} accessibilityRole="button">
      <IconCircle name="lock" size={38} bg={colors.mustard} color={colors.ink} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={styles.proBannerTitle} numberOfLines={1} adjustsFontSizeToFit>
          {atFreeLimit ? `${selectedCount} crops picked. Want more?` : 'Planning a bigger garden?'}
        </Text>
        <Text style={styles.proBannerSub} numberOfLines={1} adjustsFontSizeToFit>Free for 14 days, then $2.99/mo</Text>
      </View>
      <View style={styles.proBannerCta}>
        <Text style={styles.proBannerCtaText}>Try free</Text>
      </View>
    </TouchableOpacity>
  ) : null;

  return (
    <View style={styles.screen}>
      <ScrollView style={styles.scroll} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        {/* Opened on the suggestions and then browsed: Back returns to them first. */}
        <ScreenHeader
          onBack={() => (openOnSuggestions && !showSuggestions ? setShowSuggestions(true) : onBack())}
          title="Crops"
          sub={
            showSuggestions && profile.location
              ? `Here's what grows well near ${profile.location.label} right now. Add one, or browse everything.`
              : 'Tap a crop to add it, then set when you planted it.'
          }
        />
        {/* At the limit the Pro card carries the count, so there's one thing, not two. */}
        {!profile.isPro && !atFreeLimit ? (
          <View style={styles.countChip}>
            <Text style={styles.countChipText}>
              {selectedCount === 0
                ? `Start with up to ${FREE_CROP_LIMIT}. Change them anytime.`
                : `${selectedCount} of ${FREE_CROP_LIMIT} picked · change them anytime`}
            </Text>
          </View>
        ) : null}

        {atFreeLimit ? proBanner : null}

        {showSuggestions ? (
          suggestions ? (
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
          )
        ) : null}
        {suggestToggle}

        <View style={[styles.findRow, showSuggestions && styles.hidden]}>
        <View style={styles.searchBox}>
          <LineIcon name="search" size={18} color={colors.inkSoft} strokeWidth={2.2} />
          <TextInput
            style={styles.searchInput}
            value={query}
            onChangeText={(t) => {
              setQuery(t);
              setCategoryMenuOpen(false);
            }}
            placeholder="Search crops"
            placeholderTextColor={colors.inkSoft}
            autoCorrect={false}
            autoCapitalize="none"
            returnKeyType="search"
            clearButtonMode="never"
            accessibilityLabel="Search crops"
          />
          {query ? (
            <TouchableOpacity onPress={() => setQuery('')} hitSlop={10} accessibilityRole="button" accessibilityLabel="Clear search">
              <LineIcon name="close" size={16} color={colors.inkSoft} strokeWidth={2.4} />
            </TouchableOpacity>
          ) : null}
        </View>

        <TouchableOpacity
          style={[styles.categoryDropdown, !!q && styles.hidden]}
          onPress={() => setCategoryMenuOpen((o) => !o)}
          accessibilityRole="button"
          accessibilityLabel={`Category: ${activeCategoryOption.label}`}
        >
          <Text style={styles.categoryDropdownLabel} numberOfLines={1}>
              {activeCategoryOption.key === 'all' ? 'Filter' : activeCategoryOption.label}
            </Text>
          <Text style={styles.categoryDropdownChevron}>{categoryMenuOpen ? '▴' : '▾'}</Text>
        </TouchableOpacity>
        </View>

        {categoryMenuOpen && !showSuggestions && !q ? (
          <View style={styles.categoryMenu}>
            {categoryOptions.map((opt, i) => {
              const sel = opt.key === category;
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
                  {sel ? <LineIcon name="check" size={16} color={colors.pine} strokeWidth={2.4} /> : null}
                </TouchableOpacity>
              );
            })}
          </View>
        ) : null}

        {q && visibleCrops.length === 0 && !showSuggestions ? (
          <Text style={styles.searchEmpty}>No crops match "{query.trim()}". Try a shorter word, like "bean" or "berry".</Text>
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
                  accessibilityLabel={atFreeLimit ? `${cropLabel(c)}, needs Pro` : cropLabel(c)}
                >
                  <CropIcon crop={c} size={36} />
                  <View style={styles.cropLabelRow}>
                    <Text style={styles.cropLabel}>{cropLabel(c)}</Text>
                    {atFreeLimit ? <LineIcon name="lock" size={13} color={colors.inkSoft} strokeWidth={2.2} /> : null}
                  </View>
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
                  <CropIcon crop={c} size={30} />
                  <Text style={styles.cropLabelExpanded}>{cropLabel(c)}</Text>
                  <IconCircle name="check" size={26} bg={colors.pine} color={colors.onPine} />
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
                  <PillButton
                    small
                    icon="check"
                    label="Just planted it? Mark as planted today"
                    accessibilityLabel={`Mark ${cropLabel(c)} as planted today`}
                    onPress={() => handleMarkPlanted(c)}
                  />
                ) : null}
              </View>
            );
          })}
        </View>

        {!atFreeLimit ? proBanner : null}
      </ScrollView>

      {/* No Done button (TestFlight note 2026-11-20): every tap already
          saves, and Back or the tab bar leave. This just anchors the
          "Added" toast above the tab bar. */}
      <View style={styles.toastAnchor}>
        {toast ? (
          <View style={styles.toast} pointerEvents="none">
            <Text style={styles.toastText}>{toast}</Text>
          </View>
        ) : null}
      </View>

      <TabBar active={activeTab} onPress={onTabPress} />
    </View>
  );
}

const styles = StyleSheet.create({
  // The suggestions view replaces the full catalog until "Browse all crops".
  hidden: { display: 'none' },
  screen: { flex: 1, backgroundColor: colors.paper },
  scroll: { flex: 1 },
  content: { ...page },
  divider: { borderTopWidth: 1, borderTopColor: colors.line },
  sub: { fontFamily: fonts.body, fontSize: 14.5, lineHeight: 21, color: colors.inkSoft },
  countChip: {
    alignSelf: 'flex-start',
    backgroundColor: colors.mustard,
    borderRadius: radius.pill,
    paddingVertical: 8,
    paddingHorizontal: 12,
  },
  countChipText: { fontFamily: fonts.bodyBold, fontSize: 13, color: colors.ink },
  suggestToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderWidth: 2,
    borderStyle: 'dashed',
    borderColor: colors.pine,
    borderRadius: 20,
    paddingVertical: 12,
    paddingHorizontal: 16,
  },
  suggestSmall: { fontFamily: fonts.body, fontSize: 13, color: colors.inkSoft },
  suggestLabel: { fontFamily: fonts.bodyBold, fontSize: 15, color: colors.pine, marginTop: 4 },
  suggestChevron: { fontFamily: fonts.body, fontSize: 22, color: colors.pine },
  findRow: { flexDirection: 'row', gap: 12 },
  searchBox: {
    flex: 1,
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
  searchInput: { flex: 1, fontFamily: fonts.body, fontSize: 15, color: colors.ink, paddingVertical: 12 },
  searchEmpty: { fontFamily: fonts.body, fontSize: 14.5, lineHeight: 21, color: colors.inkSoft, paddingHorizontal: 4 },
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
  categoryDropdownLabel: { maxWidth: 120, fontFamily: fonts.bodyBold, fontSize: 14.5, color: colors.ink },
  categoryDropdownChevron: { fontFamily: fonts.bodyBold, fontSize: 13, color: colors.inkSoft },
  categoryMenu: { backgroundColor: colors.card, borderRadius: 20, overflow: 'hidden', },
  categoryMenuItem: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, paddingHorizontal: 16 },
  categoryMenuItemSelected: { backgroundColor: colors.selectedBg },
  categoryMenuLabel: { flex: 1, fontFamily: fonts.bodySemiBold, fontSize: 14.5, color: colors.ink },
  categoryMenuLabelSelected: { flex: 1, fontFamily: fonts.bodyBold, fontSize: 14.5, color: colors.pine },
  cropGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  cropCard: {
    width: '48%',
    backgroundColor: colors.card,
    borderRadius: 20,
    paddingVertical: 16,
    paddingHorizontal: 12,
    alignItems: 'center',
    gap: 8,
  },
  cropCardLocked: { opacity: 0.6 },
  cropLabelRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  cropLabel: { fontFamily: fonts.bodyBold, fontSize: 14, color: colors.ink },
  cropCardExpanded: {
    width: '100%',
    backgroundColor: colors.selectedBg,
    borderWidth: 2,
    borderColor: colors.pine,
    borderRadius: 20,
    padding: 16,
    gap: 12,
  },
  cropCardExpandedHeader: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  cropLabelExpanded: { flex: 1, fontFamily: fonts.bodyBold, fontSize: 15.5, color: colors.ink },
  bucketPrompt: { fontFamily: fonts.bodyBold, fontSize: 13, color: colors.ink },
  pillRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  pill: {
    borderWidth: 1.5,
    borderColor: colors.ink,
    borderRadius: radius.pill,
    paddingVertical: 8,
    paddingHorizontal: 12,
  },
  pillSelected: { backgroundColor: colors.pine, borderColor: colors.pine },
  pillText: { fontFamily: fonts.bodyBold, fontSize: 12.5, color: colors.ink },
  pillTextSelected: { fontFamily: fonts.bodyBold, fontSize: 12.5, color: colors.onPine },
  proBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: colors.pine,
    borderRadius: 20,
    paddingVertical: 12,
    paddingLeft: 16,
    paddingRight: 12,
  },
  proBannerTitle: { fontFamily: fonts.bodyBold, fontSize: 14.5, color: colors.onPine },
  proBannerSub: { fontFamily: fonts.body, fontSize: 12.5, color: colors.pineFoot, marginTop: 4 },
  proBannerCta: { backgroundColor: colors.mustard, borderRadius: radius.pill, paddingVertical: 8, paddingHorizontal: 12 },
  proBannerCtaText: { fontFamily: fonts.bodyBold, fontSize: 13, color: colors.ink },
  toastAnchor: { height: 0 },
  toast: {
    position: 'absolute',
    bottom: '100%',
    left: 16,
    right: 16,
    marginBottom: 12,
    alignItems: 'center',
  },
  toastText: {
    backgroundColor: colors.ink,
    color: colors.paper,
    fontFamily: fonts.bodySemiBold,
    fontSize: 13.5,
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderRadius: 999,
    overflow: 'hidden',
  },
});
