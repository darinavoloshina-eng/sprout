// OnboardingScreen.tsx
// Screens 2a-2d + 5c from the design handoff — the setup flow, rebuilt to
// match the new visual language after the rest of the app moved to it.
//
// Two deliberate departures from the mockup, both functional necessities:
//  - Watering method (drip/hand + emitter math) isn't asked here, per the
//    README ("do not reinstate it") — but scheduleEngine still needs it to
//    compute a watering task, so new gardens default to drip / 12" / 12" /
//    0.5 GPH. Editable later would need a Settings row that doesn't exist
//    yet.
//  - "When did you plant" stays folded into the crop step. It's not in the
//    mockup, but it's what alertsEngine and the whole stage-content system
//    (My Garden, Plant Detail, Home's tasks) key off; dropping it would
//    silently default every crop to "2-4 weeks" forever.
// The mockup's 2d asked for an email tied to a weekly digest promise this
// app can't keep (no backend to send it from) — that promise is still
// dropped, but the address itself is collected again as the last onboarding
// step. No account/auth system backs it — it's a local field, not a login —
// but for a brand-new garden (no `existing` profile) providing it is what
// actually triggers `saveProfile`; skipping shows the schedule for this
// session only and nothing survives a restart. That gate only applies to
// first-time setup — editing an already-saved garden via Settings always
// persists on Skip too, since forcing email again on every edit would
// punish returning users for a choice they already made once.
//
// Free used to mean four specific named crops and nothing else was even
// visible in the crop step. It's a count now, not a list: every crop in
// every category is browsable for free, and the FREE_CROP_LIMIT'th + 1
// pick is what actually opens the paywall (see atFreeLimit/toggleCrop
// below). FREE_CROPS/PRO_CROPS just seed the combined catalog at this
// point — they no longer gate visibility. Kept in sync with the same rule
// in EditCropsScreen.tsx.

import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Linking,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import * as Location from 'expo-location';
import { BED_SIZES, CropKey, SunExposure } from '../engines/scheduleEngine';
import { UnitSystem } from '../utils/units';
import { PlantedBackdate } from '../engines/alertsEngine';
import { assumedPlantedDateForBucket, withAssumedPlantedDates } from '../engines/taskEngine';
import { plantingWarning } from '../engines/seasonFit';
import { fetchWeather, geocodeSearch, reverseGeocode } from '../api/weather';
import { getCurrentPositionWithTimeout } from '../api/location';
import { saveProfile } from '../api/storage';
import { recordEmailOptIn } from '../api/subscribe';
import { CURRENT_SCHEMA_VERSION, FrostEstimate, GardenProfile, LocationInfo } from '../types';
import { colors, fonts, radius, space } from '../theme';
import { CROP_CATEGORY, CropCategory, cropIcon, cropIconBg, cropLabel, FREE_CROP_LIMIT, isOfferedCategory, isOfferedCrop, plantedBucketsFor } from '../cropMeta';
import { CropIcon } from '../components/ui';
import { SuggestionsList } from '../components/Suggestions';
import { suggestCrops, Suggestions } from '../engines/suggestions';
import { estimateFrostDates, FROST_METHOD } from '../api/frost';
import { plantingGuidanceFor } from '../engines/plantingGuide';
import { NEXT_ACTION, STAGE_HEADLINE } from '../plantStageContent';
import { PRIVACY_POLICY_URL } from '../legal';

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
const SUN_OPTIONS: { key: SunExposure; icon: string; label: string; description: string }[] = [
  { key: 'full', icon: '☀️', label: 'Full sun all day', description: '6+ hours, no real shade' },
  { key: 'morning', icon: '🌤️', label: 'Morning sun, afternoon shade', description: 'Common in coastal fog areas' },
  { key: 'shade', icon: '⛅', label: 'Mostly shade', description: 'Dappled or under 4 hrs direct' },
];
const STEP_LABELS = ['seed', 'sprout', 'leaf', 'bloom'];
const STEP_JUSTIFY = ['flex-start', 'center', 'center', 'flex-end'] as const;

type Step = 'crops' | 'payoff' | 'location' | 'space' | 'save' | 'email';

function StepDots({ current }: { current: 0 | 1 | 2 | 3 }) {
  const fillPct = (current + 1) * 25;
  return (
    <View style={styles.dotsWrap}>
      <View style={styles.dotsRow}>
        <View style={styles.dotsTrack} />
        <View style={[styles.dotsFill, { width: `${fillPct}%` }]} />
        {[0, 1, 2, 3].map((i) => (
          <View key={i} style={[styles.dotSlot, { justifyContent: STEP_JUSTIFY[i] }]}>
            <View style={[styles.dot, i < current && styles.dotFilled, i === current && styles.dotCurrent]} />
          </View>
        ))}
      </View>
      <Text style={styles.dotsLabel}>
        {STEP_LABELS[current]} · step {current + 1} of 4
      </Text>
    </View>
  );
}

const CATEGORY_OPTIONS: { key: CropCategory | 'all'; label: string; icon: string }[] = [
  { key: 'all', label: 'All crops', icon: '🌱' },
  { key: 'vegetable', label: 'Vegetables', icon: '🥕' },
  { key: 'fruit', label: 'Fruit', icon: '🍓' },
  { key: 'herb', label: 'Herbs', icon: '🌿' },
  { key: 'flower', label: 'Flowers', icon: '🌻' },
  { key: 'tree', label: 'Trees', icon: '🌳' },
];

export default function OnboardingScreen({
  existing,
  onDone,
  onCancel,
  onOpenPaywall,
}: {
  existing: GardenProfile | null;
  onDone: (p: GardenProfile) => void;
  onCancel?: () => void;
  onOpenPaywall: () => void;
}) {
  // A new garden starts with where it is, so the crop step can open on
  // what grows well there right now (most beginners don't know what to
  // pick). Editing a saved garden goes straight to its crops.
  const [step, setStep] = useState<Step>(existing ? 'crops' : 'location');
  const [crops, setCrops] = useState<Set<CropKey>>(new Set(existing?.crops ?? []));
  const [plantedWeeks, setPlantedWeeks] = useState<Partial<Record<CropKey, PlantedBackdate>>>(
    existing?.plantedWeeks ?? {}
  );
  const [plantedDates, setPlantedDates] = useState<Partial<Record<CropKey, string>>>(
    existing?.plantedDates ?? {}
  );
  const [sun, setSun] = useState<SunExposure | null>(existing?.sun ?? null);
  // Bed size used to be asked in this step; no longer surfaced, so this
  // just carries forward whatever an existing garden already had, or the
  // same 4x8 default a new one always used to land on anyway (see
  // BED_SIZES in scheduleEngine.ts — it's still the schedule math's input,
  // just no longer a question the user answers).
  const bedKey = existing ? `${existing.bedWidthFt}x${existing.bedLengthFt}` : '4x8';
  const [gardenType, setGardenType] = useState<'raised' | 'ground'>(existing?.gardenType ?? 'raised');
  const [notificationsEnabled, setNotificationsEnabled] = useState(existing?.notificationsEnabled ?? true);
  const [email, setEmail] = useState(existing?.email ?? '');
  const [emailOptIn, setEmailOptIn] = useState(existing?.emailOptIn ?? false);

  const [location, setLocation] = useState<LocationInfo | null>(existing?.location ?? null);
  const [locating, setLocating] = useState(false);
  const [showManualEntry, setShowManualEntry] = useState(false);
  const [manualQuery, setManualQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [locationHint, setLocationHint] = useState<string | null>(null);

  const [saving, setSaving] = useState(false);

  // "Not sure? See what grows well near you": needs the location before
  // the location step, so it asks for it inline, then looks up the frost
  // history to time suggestions by. That location carries on into the
  // location step, and the frost estimate into the saved garden.
  const [category, setCategory] = useState<CropCategory | 'all'>('all');
  const [categoryMenuOpen, setCategoryMenuOpen] = useState(false);
  const [showSuggestions, setShowSuggestions] = useState(!existing);
  const [suggestFrost, setSuggestFrost] = useState<{ lat: number; lon: number; frost: FrostEstimate | null } | null>(null);
  const [suggestions, setSuggestions] = useState<Suggestions | null>(null);
  const [frostLoading, setFrostLoading] = useState(false);

  useEffect(() => {
    if (!location) return;
    if (suggestFrost && suggestFrost.lat === location.lat && suggestFrost.lon === location.lon) return;
    let cancelled = false;
    setFrostLoading(true);
    (async () => {
      const known =
        existing?.frostDates && (existing.frostDates.method ?? 1) >= FROST_METHOD &&
        existing.location?.lat === location.lat && existing.location?.lon === location.lon
          ? existing.frostDates
          : null;
      const frost = known ?? (await estimateFrostDates(location.lat, location.lon).catch(() => null));
      if (cancelled) return;
      setSuggestFrost({ lat: location.lat, lon: location.lon, frost });
      setFrostLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [location?.lat, location?.lon]);

  // Worked out each time the list opens, leaving out anything already
  // picked. Not while it's open, so a crop added from it stays put as
  // "✓ Added" (tap again to undo) instead of vanishing.
  useEffect(() => {
    if (!showSuggestions || !suggestFrost) return;
    setSuggestions(suggestCrops(suggestFrost.frost, [...new Set([...(existing?.crops ?? []), ...crops])]));
  }, [showSuggestions, suggestFrost]);

  /** "Add 4 easy picks for me": fills the open free slots with the first
   * suggestions (plant-outside-now first, beginner-friendly first within
   * each list), as not planted yet, like adding them one by one. */
  function addStarterPicks() {
    if (!suggestions) return;
    const nowPicks = [...suggestions.outside, ...suggestions.indoors];
    const pool = (nowPicks.length > 0 ? nowPicks : suggestions.soon).map((x) => x.crop);
    const room = existing?.isPro ? FREE_CROP_LIMIT : FREE_CROP_LIMIT - crops.size;
    const picks = [...new Set(pool)].filter((c) => !crops.has(c)).slice(0, Math.max(0, room));
    if (picks.length === 0) return;
    setPlantedWeeks((w) => ({ ...w, ...Object.fromEntries(picks.map((c) => [c, 'w0' as PlantedBackdate])) }));
    setCrops(new Set([...crops, ...picks]));
  }

  function toggleSuggested(c: CropKey) {
    if (!crops.has(c) && !atFreeLimit) setPlantedWeeks((w) => ({ ...w, [c]: 'w0' }));
    toggleCrop(c, false);
  }

  // Free is a count, not a fixed list of named crops — see EditCropsScreen
  // for the same rule applied post-onboarding.
  const atFreeLimit = !existing?.isPro && crops.size >= FREE_CROP_LIMIT;

  function toggleCrop(c: CropKey, warnIfOutOfSeason = true) {
    if (crops.has(c)) {
      const next = new Set(crops);
      next.delete(c);
      setCrops(next);
      return;
    }
    if (atFreeLimit) {
      onOpenPaywall();
      return;
    }
    const next = new Set(crops);
    next.add(c);
    setCrops(next);
    if (!warnIfOutOfSeason) return;
    // Added from the grid, it starts on "1-4 wks ago" without a tap on
    // that pill, so give the out-of-season heads-up here too.
    const frost = suggestFrost?.frost ?? existing?.frostDates ?? null;
    const assumedDate = assumedPlantedDateForBucket('w2');
    const warning =
      assumedDate && frost ? plantingWarning({ frostDates: frost } as GardenProfile, c, new Date(assumedDate)) : null;
    if (warning) {
      Alert.alert(warning.title, warning.body, [
        { text: 'Plan it for spring', onPress: () => setPlantedWeeks((w) => ({ ...w, [c]: 'w0' })) },
        { text: 'Plant it anyway', style: 'cancel' },
      ]);
    }
  }

  async function useMyLocation() {
    setLocating(true);
    setLocationHint(null);
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== 'granted') {
        setShowManualEntry(true);
        setLocationHint('No problem, type your city instead and everything still works.');
        return;
      }
      const pos = await getCurrentPositionWithTimeout();
      const label = await reverseGeocode(pos.coords.latitude, pos.coords.longitude);
      setLocation({ lat: pos.coords.latitude, lon: pos.coords.longitude, label });
    } catch {
      setShowManualEntry(true);
      setLocationHint("Couldn't read your location. Type your city instead.");
    } finally {
      setLocating(false);
    }
  }

  async function searchManualLocation() {
    const query = manualQuery.trim();
    if (!query) return;
    setSearching(true);
    setLocationHint(null);
    try {
      const found = await geocodeSearch(query);
      if (!found) {
        setLocationHint('No match for that. Try a nearby city or town.');
        return;
      }
      setLocation(found);
    } catch {
      setLocationHint('Search failed. Check your connection and try again.');
    } finally {
      setSearching(false);
    }
  }

  const cropList = Array.from(crops).filter((c): c is CropKey => c !== 'other');
  const bed = BED_SIZES.find((b) => b.key === bedKey) ?? BED_SIZES[BED_SIZES.length - 1];
  const units: UnitSystem = existing?.units ?? 'imperial';
  const step0Valid = crops.size > 0;
  const step1Valid = !!location && !!sun;
  const emailValid = /\S+@\S+\.\S+/.test(email.trim());

  async function finish(
    finalSun: SunExposure,
    finalLocation: LocationInfo | null,
    finalEmail?: string,
    finalEmailOptIn?: boolean
  ) {
    setSaving(true);
    try {
      let weather = null;
      let weatherFetchedAt: string | null = null;
      if (finalLocation) {
        try {
          weather = await fetchWeather(finalLocation.lat, finalLocation.lon);
          weatherFetchedAt = new Date().toISOString();
        } catch {
          weather = null;
        }
      }

      // withAssumedPlantedDates: a crop left on the default "1-4 wks ago"
      // pick still needs a date for the season check.
      const profile: GardenProfile = withAssumedPlantedDates({
        schemaVersion: CURRENT_SCHEMA_VERSION,
        crops: Array.from(crops),
        plantedWeeks,
        plantedDates,
        sun: finalSun,
        bedWidthFt: bed.widthFt,
        bedLengthFt: bed.lengthFt,
        gardenType,
        // Not asked here — see file header. Method defaults to drip for a
        // brand-new garden; the emitter/spacing numbers are left unset so
        // the Settings pills start blank rather than pre-highlighted —
        // scheduleEngine falls back to 12"/12"/0.5 GPH until the user picks.
        // An edit preserves whatever was set in Settings rather than
        // silently reverting it.
        method: existing?.method ?? 'drip',
        lineSpacingIn: existing?.lineSpacingIn,
        emitterSpacingIn: existing?.emitterSpacingIn,
        emitterGph: existing?.emitterGph,
        location: finalLocation,
        // The estimate looked up for suggestions, when it's for this same
        // spot, so it isn't fetched twice (see useFrostDates).
        frostDates:
          finalLocation && suggestFrost?.frost && suggestFrost.lat === finalLocation.lat && suggestFrost.lon === finalLocation.lon
            ? suggestFrost.frost
            : undefined,
        weather,
        weatherFetchedAt,
        scheduledReminders: existing?.scheduledReminders ?? [],
        notificationsEnabled,
        harvests: existing?.harvests ?? [],
        taskCompletions: existing?.taskCompletions ?? {},
        photos: existing?.photos ?? [],
        units: existing?.units,
        email: finalEmail?.trim() || existing?.email,
        emailOptIn: finalEmailOptIn ?? existing?.emailOptIn,
        isPro: existing?.isPro,
        savedAt: new Date().toISOString(),
      });

      await saveProfile(profile);
      const trimmedEmail = finalEmail?.trim();
      if (trimmedEmail && finalEmailOptIn) recordEmailOptIn(trimmedEmail, true);
      onDone(profile);
    } catch {
      Alert.alert('Could not save your garden', 'Something went wrong writing to this device. Try again.');
    } finally {
      setSaving(false);
    }
  }

  // Payoff preview content — real, derived from the crops actually picked,
  // reusing the same stage copy My Garden and Plant Detail show.
  const payoffFrost = (location && suggestFrost?.lat === location.lat && suggestFrost?.lon === location.lon ? suggestFrost.frost : null) ?? existing?.frostDates ?? null;
  // "green onions, chard and bok choy"
  const cropNames = cropList.map((c) => cropLabel(c).toLowerCase());
  const cropListText =
    cropNames.length === 0 ? 'crops' : cropNames.length === 1 ? cropNames[0] : `${cropNames.slice(0, -1).join(', ')} and ${cropNames[cropNames.length - 1]}`;
  const previewCrops = cropList.slice(0, 3);
  const n = Math.max(1, cropList.length);
  const weekCounts = [n, Math.max(1, n - 1), n + 1, Math.max(1, n - 1)];

  const suggestToggle = (
    <TouchableOpacity
      style={styles.suggestToggle}
      onPress={() => setShowSuggestions((v) => !v)}
      accessibilityRole="button"
    >
      <Text style={styles.suggestIcon}>{showSuggestions ? '🔎' : '🌱'}</Text>
      <Text style={styles.suggestLabel}>
        {showSuggestions ? 'Know what you want? Browse all crops' : 'Not sure? See what grows well near you right now'}
      </Text>
      <Text style={styles.categoryDropdownChevron}>›</Text>
    </TouchableOpacity>
  );

  return (
    <View style={styles.screen}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        {step !== 'payoff' && (
          <StepDots current={step === 'location' ? 0 : step === 'crops' ? 1 : step === 'space' ? 2 : 3} />
        )}

        {step === 'crops' && (
          <>
            <View style={styles.topRow}>
              {onCancel ? (
                <TouchableOpacity onPress={onCancel} accessibilityRole="button">
                  <Text style={styles.back}>‹ Back to my garden</Text>
                </TouchableOpacity>
              ) : (
                <TouchableOpacity onPress={() => setStep('location')} accessibilityRole="button">
                  <Text style={styles.back}>‹ Back</Text>
                </TouchableOpacity>
              )}
            </View>
            <Text style={styles.eyebrow}>Your crops</Text>
            <Text style={styles.h1}>What would you love to grow?</Text>
            <Text style={styles.sub}>
              {showSuggestions && location
                ? `Here's what grows well near ${location.label} right now. Add a few, or browse everything.`
                : "Pick a few foods you'd love to eat from your garden. We'll show you when and how to grow each one."}
            </Text>
            {!existing?.isPro ? (
              <Text style={styles.freeCountText}>
                {crops.size === 0
                  ? `Start with up to ${FREE_CROP_LIMIT}. You can change them anytime.`
                  : `${crops.size} of ${FREE_CROP_LIMIT} picked · change them anytime`}
              </Text>
            ) : null}

            {!showSuggestions ? suggestToggle : null}

            {showSuggestions ? (
              <View style={styles.suggestPanel}>
                {!location ? (
                  <>
                    <Text style={styles.suggestHint}>First, where's your garden?</Text>
                    <TouchableOpacity style={styles.locationCard} onPress={useMyLocation} accessibilityRole="button">
                      <Text style={styles.locationIcon}>📍</Text>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.locationTitle}>{locating ? 'Locating…' : 'Use my location'}</Text>
                        <Text style={styles.locationSub}>Or type your city below</Text>
                      </View>
                    </TouchableOpacity>
                    <View style={styles.manualRow}>
                      <TextInput
                        style={styles.input}
                        value={manualQuery}
                        onChangeText={setManualQuery}
                        placeholder="City or ZIP"
                        placeholderTextColor={colors.inkSoft}
                        autoCorrect={false}
                        returnKeyType="search"
                        onSubmitEditing={searchManualLocation}
                        accessibilityLabel="City or ZIP"
                      />
                      <TouchableOpacity style={styles.findButton} onPress={searchManualLocation} disabled={searching} accessibilityRole="button">
                        {searching ? <ActivityIndicator color={colors.onPine} /> : <Text style={styles.findButtonText}>Find</Text>}
                      </TouchableOpacity>
                    </View>
                    {locationHint ? <Text style={styles.hint}>{locationHint}</Text> : null}
                  </>
                ) : frostLoading || !suggestFrost ? (
                  <View style={styles.suggestLoading}>
                    <ActivityIndicator />
                    <Text style={styles.suggestHint}>Checking the weather history for {location.label}…</Text>
                  </View>
                ) : suggestions ? (
                  <>
                    {(existing?.isPro || crops.size < FREE_CROP_LIMIT) &&
                    [...suggestions.outside, ...suggestions.indoors, ...suggestions.soon].some((x) => !crops.has(x.crop)) ? (
                      <TouchableOpacity style={styles.starterButton} onPress={addStarterPicks} accessibilityRole="button">
                        <Text style={styles.starterButtonText}>
                          {crops.size === 0 || existing?.isPro
                            ? `✨ Add ${FREE_CROP_LIMIT} easy picks for me`
                            : `✨ Fill my last ${FREE_CROP_LIMIT - crops.size === 1 ? 'spot' : `${FREE_CROP_LIMIT - crops.size} spots`} with easy picks`}
                        </Text>
                      </TouchableOpacity>
                    ) : null}
                    <Text style={styles.suggestHint}>Good picks for {location.label}:</Text>
                    <SuggestionsList suggestions={suggestions} isAdded={(c) => crops.has(c)} onToggle={toggleSuggested} />
                  </>
                ) : (
                  <Text style={styles.suggestHint}>
                    We couldn't find frost history for {location.label}. Pick anything you'd love to eat below, and
                    GardenWise will work out the timing.
                  </Text>
                )}
              </View>
            ) : null}
            {showSuggestions ? suggestToggle : null}

            <TouchableOpacity
              style={[styles.categoryDropdown, showSuggestions && styles.hidden]}
              onPress={() => setCategoryMenuOpen((o) => !o)}
              accessibilityRole="button"
              accessibilityLabel={`Category: ${CATEGORY_OPTIONS.find((o) => o.key === category)!.label}`}
            >
              <Text style={styles.categoryDropdownIcon}>
                {CATEGORY_OPTIONS.find((o) => o.key === category)!.icon}
              </Text>
              <Text style={styles.categoryDropdownLabel}>
                {CATEGORY_OPTIONS.find((o) => o.key === category)!.label}
              </Text>
              <Text style={styles.categoryDropdownChevron}>{categoryMenuOpen ? '▴' : '▾'}</Text>
            </TouchableOpacity>

            {categoryMenuOpen && !showSuggestions ? (
              <View style={styles.categoryMenu}>
                {CATEGORY_OPTIONS.filter((o) => o.key === 'all' || isOfferedCategory(o.key, existing?.crops ?? [])).map((opt, i, opts) => {
                  const sel = opt.key === category;
                  return (
                    <TouchableOpacity
                      key={opt.key}
                      style={[
                        styles.categoryMenuItem,
                        i === opts.length - 1 && styles.categoryMenuItemLast,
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
                      {sel ? <Text style={styles.categoryMenuCheck}>✓</Text> : null}
                    </TouchableOpacity>
                  );
                })}
              </View>
            ) : null}

            <View style={[styles.cropGrid, showSuggestions && styles.hidden]}>
              {[...FREE_CROPS, ...PRO_CROPS]
                .filter((c) => (category === 'all' || CROP_CATEGORY[c] === category) && isOfferedCrop(c, existing?.crops ?? []))
                .sort((a, b) => cropLabel(a).localeCompare(cropLabel(b)))
                .map((c) => {
                const selected = crops.has(c);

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
                        const sel = (plantedWeeks[c] ?? 'w2') === b.key;
                        return (
                          <TouchableOpacity
                            key={b.key}
                            style={[styles.pill, sel && styles.pillSelected]}
                            onPress={() => {
                              // A manual backdate pill is a deliberate
                              // correction, so it always wins over whatever
                              // exact date was tracked before — but rather
                              // than clearing that date outright, it's
                              // replaced with a fresh best-guess for the
                              // new bucket (see assumedPlantedDateForBucket
                              // in taskEngine.ts) so succession and feed
                              // reminders still have something to anchor to.
                              const assumedDate = assumedPlantedDateForBucket(b.key);
                              const apply = (key: PlantedBackdate, date: string | null) => {
                                setPlantedWeeks({ ...plantedWeeks, [c]: key });
                                if (date) {
                                  setPlantedDates({ ...plantedDates, [c]: date });
                                } else {
                                  const { [c]: _cleared, ...rest } = plantedDates;
                                  setPlantedDates(rest);
                                }
                              };
                              // A summer crop picked as planted out of season
                              // gets the same heads-up as in My Garden, when
                              // the frost dates are already known.
                              const frost = suggestFrost?.frost ?? existing?.frostDates ?? null;
                              const warning =
                                assumedDate && frost
                                  ? plantingWarning({ frostDates: frost } as GardenProfile, c, new Date(assumedDate))
                                  : null;
                              if (warning) {
                                Alert.alert(warning.title, warning.body, [
                                  { text: 'Plan it for spring', onPress: () => apply('w0', null) },
                                  { text: 'Plant it anyway', style: 'cancel', onPress: () => apply(b.key, assumedDate) },
                                ]);
                                return;
                              }
                              apply(b.key, assumedDate);
                            }}
                            accessibilityRole="radio"
                            accessibilityState={{ selected: sel }}
                          >
                            <Text style={sel ? styles.pillTextSelected : styles.pillText}>{b.label}</Text>
                          </TouchableOpacity>
                        );
                      })}
                    </View>

                    {(plantedWeeks[c] ?? 'w2') === 'w0' ? (
                      <TouchableOpacity
                        style={styles.markPlantedButton}
                        onPress={() => {
                          setPlantedWeeks({ ...plantedWeeks, [c]: 'w2' });
                          setPlantedDates({ ...plantedDates, [c]: new Date().toISOString() });
                        }}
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

            {!existing?.isPro && (
              <TouchableOpacity style={styles.proBanner} onPress={onOpenPaywall} accessibilityRole="button">
                <View style={styles.proBannerIconWrap}>
                  <Text style={styles.proBannerIcon}>🔒</Text>
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.proBannerTitle}>Grow more than {FREE_CROP_LIMIT} crops</Text>
                  <Text style={styles.proBannerSub}>Grow every crop you want · $2.99/mo</Text>
                </View>
                <View style={styles.proBannerCta}>
                  <Text style={styles.proBannerCtaText}>Try free</Text>
                </View>
              </TouchableOpacity>
            )}

            <View style={styles.spacer} />
            <TouchableOpacity
              style={[styles.cta, !step0Valid && styles.ctaDisabled]}
              onPress={() => setStep('payoff')}
              disabled={!step0Valid}
              accessibilityRole="button"
            >
              <Text style={styles.ctaText}>
                Continue{crops.size > 0 ? ` · ${crops.size} selected` : ''}
              </Text>
            </TouchableOpacity>
          </>
        )}

        {step === 'payoff' && (
          <>
            <Text style={styles.eyebrow}>Here's the idea</Text>
            <Text style={styles.h1}>Your first month of growing, planned</Text>
            <Text style={styles.sub}>
              {location && payoffFrost
                ? `Built from your ${cropListText} and the weather history for ${location.label}.`
                : `Built from your ${cropListText} alone. A couple more questions make the dates exact for your yard.`}
            </Text>

            <View style={styles.payoffCard}>
              <Text style={styles.chartCaption}>Tasks per week</Text>
              <View style={styles.weekLabelRow}>
                {['WK 1', 'WK 2', 'WK 3', 'WK 4'].map((w) => (
                  <Text key={w} style={styles.weekLabel}>{w}</Text>
                ))}
              </View>
              <View style={styles.weekBarRow}>
                {weekCounts.map((count, i) => (
                  <View
                    key={i}
                    style={[
                      styles.weekBar,
                      (i === 0 || i === 1) && styles.weekBarSolid,
                      i === 2 && styles.weekBarHarvest,
                      i === 3 && styles.weekBarLight,
                    ]}
                  >
                    <Text style={i === 3 ? styles.weekBarTextLight : styles.weekBarText}>{count}</Text>
                  </View>
                ))}
              </View>
              <View style={styles.chartLegendRow}>
                <View style={styles.chartLegendItem}>
                  <View style={[styles.chartLegendDot, { backgroundColor: colors.mossGreen }]} />
                  <Text style={styles.chartLegendText}>Garden tasks</Text>
                </View>
                <View style={styles.chartLegendItem}>
                  <View style={[styles.chartLegendDot, { backgroundColor: colors.mustard }]} />
                  <Text style={styles.chartLegendText}>Harvest week</Text>
                </View>
                <View style={styles.chartLegendItem}>
                  <View style={[styles.chartLegendDot, { backgroundColor: colors.seasonTrack }]} />
                  <Text style={styles.chartLegendText}>Lighter week</Text>
                </View>
              </View>
              <View style={{ gap: space.sm }}>
                {previewCrops.length > 0 ? (
                  previewCrops.map((c) => (
                    <View key={c} style={styles.previewRow}>
                      <View style={[styles.previewIconWrap, { backgroundColor: cropIconBg(c) }]}>
                        <CropIcon crop={c} size={15} />
                      </View>
                      <View style={{ flex: 1 }}>
                        {(plantedWeeks[c] ?? 'w2') === 'w0' ? (
                          <>
                            <Text style={styles.previewTitle}>{plantingGuidanceFor(c, payoffFrost).headline}</Text>
                            <Text style={styles.previewSub} numberOfLines={2}>{plantingGuidanceFor(c, payoffFrost).detail}</Text>
                          </>
                        ) : (
                          <>
                            <Text style={styles.previewTitle}>{STAGE_HEADLINE[c]?.w2 ?? cropLabel(c)}</Text>
                            <Text style={styles.previewSub}>{NEXT_ACTION[c]?.w2 ?? ''}</Text>
                          </>
                        )}
                      </View>
                    </View>
                  ))
                ) : (
                  <Text style={styles.previewSub}>Pick a crop to see its first-month tasks.</Text>
                )}
              </View>
            </View>

            {!payoffFrost ? (
            <View style={styles.estimateNote}>
              <Text style={styles.estimateIcon}>📍</Text>
              <Text style={styles.estimateText}>
                These dates are estimates until GardenWise knows where you garden.{' '}
                <Text style={styles.estimateBold}>Your frost date can move them by up to 5 weeks.</Text>
              </Text>
            </View>
            ) : null}

            <View style={styles.spacer} />
            {/* A new garden already gave its location (the first step); an
                edit confirms it next. */}
            <TouchableOpacity style={styles.cta} onPress={() => setStep(existing ? 'location' : 'space')} accessibilityRole="button">
              <Text style={styles.ctaText}>Continue</Text>
            </TouchableOpacity>
          </>
        )}

        {step === 'location' && (
          <>
            <View style={styles.topRow}>
              {existing ? (
                <TouchableOpacity onPress={() => setStep('payoff')} accessibilityRole="button">
                  <Text style={styles.back}>‹ Back</Text>
                </TouchableOpacity>
              ) : null}
            </View>
            <Text style={styles.eyebrow}>{existing ? 'Your yard' : 'Getting started'}</Text>
            <Text style={styles.h1}>Where's your garden?</Text>
            <Text style={styles.sub}>
              Your location tells us what grows well where you live, and the right week to plant it.
            </Text>

            <TouchableOpacity
              style={[styles.locationCard, location && styles.locationCardSelected]}
              onPress={useMyLocation}
              accessibilityRole="button"
            >
              <Text style={styles.locationIcon}>📍</Text>
              <View style={{ flex: 1 }}>
                <Text style={styles.locationTitle}>
                  {location ? location.label : locating ? 'Locating…' : 'Use my location'}
                </Text>
                <Text style={styles.locationSub}>
                  {location ? 'Tap to change' : "We'll ask your permission, or you can type it instead"}
                </Text>
                {profileWeatherChips(location)}
              </View>
              {location ? (
                <View style={styles.locationCheck}>
                  <Text style={styles.locationCheckText}>✓</Text>
                </View>
              ) : null}
            </TouchableOpacity>
            {locating ? <ActivityIndicator style={styles.spinner} /> : null}

            {!showManualEntry && !location ? (
              <TouchableOpacity onPress={() => setShowManualEntry(true)} accessibilityRole="button">
                <Text style={styles.link}>Enter your address instead</Text>
              </TouchableOpacity>
            ) : null}

            {showManualEntry ? (
              <View style={styles.manualRow}>
                <TextInput
                  style={styles.input}
                  value={manualQuery}
                  onChangeText={setManualQuery}
                  placeholder="Street address, city, or ZIP"
                  placeholderTextColor={colors.inkSoft}
                  autoCorrect={false}
                  returnKeyType="search"
                  onSubmitEditing={searchManualLocation}
                  accessibilityLabel="Address"
                />
                <TouchableOpacity style={styles.findButton} onPress={searchManualLocation} disabled={searching} accessibilityRole="button">
                  {searching ? <ActivityIndicator color={colors.onPine} /> : <Text style={styles.findButtonText}>Find</Text>}
                </TouchableOpacity>
              </View>
            ) : null}

            {locationHint ? (
              <Text style={styles.hint}>{locationHint}</Text>
            ) : (
              <Text style={styles.privacyNote}>
                Coordinates stay on your phone. Only the weather lookup leaves the device, and it needs
                no account.
              </Text>
            )}

            <Text style={styles.sectionLabel}>Sun exposure</Text>
            {SUN_OPTIONS.map((s) => {
              const sel = sun === s.key;
              return (
                <TouchableOpacity
                  key={s.key}
                  style={[styles.optionRow, sel && styles.optionRowSelected]}
                  onPress={() => setSun(s.key)}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: sel }}
                >
                  <Text style={styles.optionIcon}>{s.icon}</Text>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.optionLabel}>{s.label}</Text>
                    <Text style={styles.optionDescription}>{s.description}</Text>
                  </View>
                </TouchableOpacity>
              );
            })}

            <View style={styles.spacer} />
            <TouchableOpacity
              style={[styles.cta, !step1Valid && styles.ctaDisabled]}
              onPress={() => setStep(existing ? 'space' : 'crops')}
              disabled={!step1Valid}
              accessibilityRole="button"
            >
              <Text style={styles.ctaText}>Continue</Text>
            </TouchableOpacity>
          </>
        )}

        {step === 'space' && (
          <>
            <View style={styles.topRow}>
              <TouchableOpacity onPress={() => setStep(existing ? 'location' : 'payoff')} accessibilityRole="button">
                <Text style={styles.back}>‹ Back</Text>
              </TouchableOpacity>
            </View>
            <Text style={styles.eyebrow}>Growing space</Text>
            <Text style={styles.h1}>Your growing space</Text>
            <Text style={styles.sub}>Tell us how you grow.</Text>

            <View style={styles.typeRow}>
              <TouchableOpacity
                style={[styles.typeCard, gardenType === 'raised' && styles.typeCardSelected]}
                onPress={() => setGardenType('raised')}
                accessibilityRole="radio"
                accessibilityState={{ selected: gardenType === 'raised' }}
              >
                <Text style={styles.typeIcon}>🪵</Text>
                <Text style={styles.typeLabel}>Raised bed</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.typeCard, gardenType === 'ground' && styles.typeCardSelected]}
                onPress={() => setGardenType('ground')}
                accessibilityRole="radio"
                accessibilityState={{ selected: gardenType === 'ground' }}
              >
                <Text style={styles.typeIcon}>🌍</Text>
                <Text style={styles.typeLabel}>In ground</Text>
              </TouchableOpacity>
            </View>

            <Text style={styles.sectionLabel}>Your plan so far</Text>
            <View style={styles.recapCard}>
              <View style={styles.recapRow}>
                <Text style={styles.recapKey}>Crops</Text>
                <Text style={styles.recapValue}>
                  {cropList.map((c) => `${cropIcon(c)} ${cropLabel(c)}`).join(' · ') || 'None yet'}
                </Text>
              </View>
              <View style={styles.recapRow}>
                <Text style={styles.recapKey}>Place</Text>
                <Text style={styles.recapValue}>
                  {[location?.label, sun ? SUN_OPTIONS.find((s) => s.key === sun)?.label : null]
                    .filter(Boolean)
                    .join(' · ') || 'Not set'}
                </Text>
              </View>
              <View style={[styles.recapRow, styles.recapRowLast]}>
                <Text style={styles.recapKey}>Space</Text>
                <Text style={styles.recapValue}>{gardenType === 'raised' ? 'Raised bed' : 'In ground'}</Text>
              </View>
            </View>
            <Text style={styles.recapFoot}>
              Your task calendar is built from these three. Change any of it later in Settings.
            </Text>

            <View style={styles.spacer} />
            <TouchableOpacity style={styles.cta} onPress={() => setStep('save')} accessibilityRole="button">
              <Text style={styles.ctaText}>Continue</Text>
            </TouchableOpacity>
          </>
        )}

        {step === 'save' && (
          <>
            <View style={styles.topRow}>
              <TouchableOpacity onPress={() => setStep('space')} accessibilityRole="button">
                <Text style={styles.back}>‹ Back</Text>
              </TouchableOpacity>
            </View>
            <Text style={styles.eyebrow}>Last thing</Text>
            <Text style={styles.h1}>Save your garden</Text>
            <Text style={styles.sub}>
              {existing
                ? 'Your plan is ready. This updates the garden already saved on your phone.'
                : 'Your plan is ready and saves to your phone from here.'}
            </Text>

            <TouchableOpacity
              style={styles.notifRow}
              onPress={() => setNotificationsEnabled((v) => !v)}
              accessibilityRole="switch"
              accessibilityState={{ checked: notificationsEnabled }}
            >
              <View style={{ flex: 1 }}>
                <Text style={styles.notifTitle}>Garden reminders</Text>
                <Text style={styles.notifSub}>A heads-up when your plants need you, so they grow healthier and give you more food. Never a daily ping.</Text>
              </View>
              <View style={[styles.switch, notificationsEnabled && styles.switchOn]}>
                <View style={[styles.knob, notificationsEnabled && styles.knobOn]} />
              </View>
            </TouchableOpacity>

            <View style={styles.lockedRow}>
              <View style={{ flex: 1 }}>
                <Text style={styles.notifTitle}>Grow-more tips</Text>
                <Text style={styles.notifSub}>When to feed, prune, and pick each crop for a bigger harvest</Text>
              </View>
              <Text style={styles.includedTag}>
                ✓ Included
              </Text>
            </View>

            <TouchableOpacity style={styles.trialCard} onPress={onOpenPaywall} accessibilityRole="button">
              <View style={styles.trialHeadRow}>
                <Text style={styles.trialEyebrow}>GardenWise Pro</Text>
                <View style={styles.trialRule} />
                <Text style={styles.trialPrice}>$2.99/mo</Text>
              </View>
              <Text style={styles.trialTitle}>Try Pro free for 14 days</Text>
              <View style={{ gap: 6, marginBottom: 13 }}>
                <Text style={styles.trialBullet}>
                  <Text style={styles.trialCheck}>✓</Text> Every crop, not just the free four
                </Text>
                <Text style={styles.trialBullet}>
                  <Text style={styles.trialCheck}>✓</Text> Fruit trees, berries, and every herb
                </Text>
                <Text style={styles.trialBullet}>
                  <Text style={styles.trialCheck}>✓</Text> Supports an independent app
                </Text>
              </View>
              <View style={styles.trialCta}>
                <Text style={styles.trialCtaText}>Start free trial</Text>
              </View>
            </TouchableOpacity>

            <View style={styles.spacer} />
            <TouchableOpacity style={styles.cta} onPress={() => setStep('email')} accessibilityRole="button">
              <Text style={styles.ctaText}>See your growing plan</Text>
            </TouchableOpacity>
          </>
        )}

        {step === 'email' && (
          <>
            <View style={styles.topRow}>
              <TouchableOpacity onPress={() => setStep('save')} accessibilityRole="button">
                <Text style={styles.back}>‹ Back</Text>
              </TouchableOpacity>
            </View>
            <Text style={styles.eyebrow}>Almost there</Text>
            <Text style={styles.h1}>Add your email</Text>
            <Text style={styles.sub}>
              Optional. Your garden is already saved on this phone either way. Add an email if
              you'd like a way to find your way back here, or opt into occasional updates below.
            </Text>

            <TextInput
              style={styles.input}
              value={email}
              onChangeText={setEmail}
              placeholder="you@example.com"
              placeholderTextColor={colors.inkSoft}
              keyboardType="email-address"
              autoCapitalize="none"
              autoCorrect={false}
              accessibilityLabel="Email address"
            />

            <TouchableOpacity
              style={styles.emailOptInRow}
              onPress={() => setEmailOptIn((v) => !v)}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: emailOptIn }}
            >
              <View style={[styles.checkbox, emailOptIn && styles.checkboxChecked]}>
                {emailOptIn ? <Text style={styles.checkboxMark}>✓</Text> : null}
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.emailOptInTitle}>Send me occasional tips and updates</Text>
                <Text style={styles.emailOptInSub}>
                  Garden tips and product news, a few times a season at most. Unchecked, your
                  email stays only on this phone.
                </Text>
              </View>
            </TouchableOpacity>

            <View style={styles.spacer} />
            <TouchableOpacity
              style={[styles.cta, !emailValid && styles.ctaDisabled]}
              onPress={() => finish(sun ?? 'full', location, email, emailOptIn)}
              disabled={saving || !emailValid}
              accessibilityRole="button"
              accessibilityState={{ disabled: saving || !emailValid }}
            >
              {saving ? (
                <ActivityIndicator color={colors.onPine} />
              ) : (
                <Text style={styles.ctaText}>Save and finish</Text>
              )}
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => finish(sun ?? 'full', location)}
              accessibilityRole="button"
              disabled={saving}
            >
              <Text style={styles.skipText}>{saving ? 'Saving…' : 'Skip for now'}</Text>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => Linking.openURL(PRIVACY_POLICY_URL)}
              accessibilityRole="link"
              style={{ alignSelf: 'center' }}
            >
              <Text style={styles.privacyLink}>Privacy Policy</Text>
            </TouchableOpacity>
          </>
        )}
      </ScrollView>
    </View>
  );
}

function profileWeatherChips(location: LocationInfo | null) {
  if (!location) return null;
  return (
    <Text style={styles.locationCoords}>
      {location.lat.toFixed(2)}°, {location.lon.toFixed(2)}°
    </Text>
  );
}

const styles = StyleSheet.create({
  // The suggestions view replaces the full catalog until "See all crops".
  hidden: { display: 'none' },
  screen: { flex: 1, backgroundColor: colors.paper },
  content: { paddingHorizontal: space.xl, paddingTop: space.md, paddingBottom: space.xxl },
  topRow: { minHeight: 20, marginBottom: space.xs, justifyContent: 'center' },
  back: { fontFamily: fonts.body, fontSize: 13, color: colors.inkSoft },
  dotsWrap: { marginBottom: space.sm },
  dotsRow: { flexDirection: 'row', alignItems: 'center', position: 'relative', height: 26, gap: 6 },
  dotsTrack: { position: 'absolute', left: 0, right: 0, top: 12, height: 2, backgroundColor: colors.line },
  dotsFill: { position: 'absolute', left: 0, top: 12, height: 2, backgroundColor: colors.mossGreen },
  dotSlot: { flex: 1, flexDirection: 'row' },
  dot: { width: 7, height: 7, borderRadius: 4, backgroundColor: colors.line, borderWidth: 4, borderColor: colors.paper },
  dotFilled: { backgroundColor: colors.mossGreen },
  dotCurrent: { width: 11, height: 11, borderRadius: 6, borderWidth: 3, backgroundColor: colors.mossGreen },
  dotsLabel: {
    fontFamily: fonts.mono,
    fontSize: 10,
    letterSpacing: 1.2,
    textTransform: 'uppercase',
    color: colors.inkSoft,
    textAlign: 'center',
    marginTop: 2,
  },
  eyebrow: {
    fontFamily: fonts.monoSemiBold,
    fontSize: 10.5,
    letterSpacing: 1.2,
    textTransform: 'uppercase',
    color: colors.mossGreen,
    marginBottom: 7,
  },
  h1: { fontFamily: fonts.heading, fontSize: 25, lineHeight: 29, color: colors.pine, marginBottom: 6 },
  sub: { fontFamily: fonts.body, fontSize: 13.5, lineHeight: 20, color: colors.inkSoft, marginBottom: 15 },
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
    marginBottom: space.md,
  },
  suggestIcon: { fontSize: 18 },
  suggestLabel: { flex: 1, fontFamily: fonts.bodySemiBold, fontSize: 13.5, lineHeight: 18, color: colors.pine },
  starterButton: {
    backgroundColor: colors.pine,
    borderRadius: radius.pill,
    paddingVertical: 13,
    paddingHorizontal: space.lg,
    alignItems: 'center',
  },
  starterButtonText: { fontFamily: fonts.bodySemiBold, fontSize: 15, color: colors.onPine },
  suggestPanel: { marginBottom: space.lg, gap: space.sm },
  suggestHint: { fontFamily: fonts.bodySemiBold, fontSize: 13, lineHeight: 18, color: colors.ink },
  suggestLoading: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingVertical: space.sm },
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
    borderRadius: 15,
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
  categoryMenuItemLast: { borderBottomWidth: 0 },
  categoryMenuItemSelected: { backgroundColor: colors.selectedBg },
  categoryMenuIcon: { fontSize: 16 },
  categoryMenuLabel: { flex: 1, fontFamily: fonts.bodySemiBold, fontSize: 13.5, color: colors.ink },
  categoryMenuLabelSelected: { flex: 1, fontFamily: fonts.bodyBold, fontSize: 13.5, color: colors.mossGreen },
  categoryMenuCheck: { fontFamily: fonts.bodyBold, fontSize: 14, color: colors.mossGreen },
  freeCountText: {
    fontFamily: fonts.bodySemiBold,
    fontSize: 11.5,
    letterSpacing: 0.2,
    color: colors.mossGreen,
    marginBottom: 16,
  },
  cropGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  cropCard: {
    width: '47%',
    backgroundColor: colors.card,
    borderWidth: 1.5,
    borderColor: colors.line,
    borderRadius: 15,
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
    borderRadius: 15,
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
  bucketPrompt: { fontFamily: fonts.bodySemiBold, fontSize: 11, letterSpacing: 0.3, color: colors.inkSoft },
  sectionLabel: {
    fontFamily: fonts.bodySemiBold,
    fontSize: 11,
    letterSpacing: 0.5,
    textTransform: 'uppercase',
    color: colors.inkSoft,
    marginBottom: 9,
    marginTop: 13,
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
    borderRadius: 15,
    padding: 14,
    marginTop: 3,
  },
  proBannerIconWrap: {
    width: 34,
    height: 34,
    borderRadius: 11,
    backgroundColor: 'rgba(217,166,46,0.22)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  proBannerIcon: { fontSize: 16 },
  proBannerTitle: { fontFamily: fonts.bodyBold, fontSize: 13, color: colors.onPine },
  proBannerSub: { fontFamily: fonts.body, fontSize: 11.5, color: colors.pineFoot, marginTop: 2 },
  proBannerCta: { backgroundColor: colors.mustard, borderRadius: 11, paddingVertical: 8, paddingHorizontal: 12 },
  proBannerCtaText: { fontFamily: fonts.bodyBold, fontSize: 12, color: colors.pine },
  spacer: { height: space.xl },
  cta: { backgroundColor: colors.pine, borderRadius: radius.xl, padding: 16, alignItems: 'center' },
  ctaDisabled: { backgroundColor: colors.disabled },
  ctaText: { fontFamily: fonts.bodyBold, fontSize: 15, color: colors.onPine },
  skipText: {
    textAlign: 'center',
    fontFamily: fonts.bodySemiBold,
    fontSize: 12.5,
    color: colors.inkSoft,
    paddingVertical: 11,
  },
  privacyLink: {
    fontFamily: fonts.bodySemiBold,
    fontSize: 11,
    color: colors.inkSoft,
    textDecorationLine: 'underline',
    paddingVertical: 6,
  },
  payoffCard: {
    backgroundColor: colors.card,
    borderWidth: 1.5,
    borderColor: colors.line,
    borderRadius: radius.xl,
    padding: 15,
    marginBottom: 13,
  },
  chartCaption: {
    fontFamily: fonts.bodySemiBold,
    fontSize: 10.5,
    letterSpacing: 0.5,
    textTransform: 'uppercase',
    color: colors.inkSoft,
    marginBottom: 8,
  },
  weekLabelRow: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 9 },
  weekLabel: { fontFamily: fonts.mono, fontSize: 10, color: colors.inkSoft },
  weekBarRow: { flexDirection: 'row', gap: 5, marginBottom: 10 },
  weekBar: { flex: 1, height: 32, borderRadius: 9, alignItems: 'center', justifyContent: 'center' },
  weekBarSolid: { backgroundColor: colors.mossGreen },
  weekBarHarvest: { backgroundColor: colors.mustard },
  weekBarLight: { backgroundColor: colors.seasonTrack },
  weekBarText: { fontFamily: fonts.bodyBold, fontSize: 10, color: colors.onPine },
  weekBarTextLight: { fontFamily: fonts.bodyBold, fontSize: 10, color: colors.inkSoft },
  chartLegendRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
    marginBottom: 13,
    paddingBottom: 13,
    borderBottomWidth: 1,
    borderBottomColor: colors.line,
  },
  chartLegendItem: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  chartLegendDot: { width: 8, height: 8, borderRadius: 4 },
  chartLegendText: { fontFamily: fonts.body, fontSize: 11, color: colors.inkSoft },
  previewRow: { flexDirection: 'row', gap: 11, alignItems: 'center' },
  previewIconWrap: { width: 34, height: 34, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  previewIconText: { fontSize: 15 },
  previewTitle: { fontFamily: fonts.bodyBold, fontSize: 12.5, color: colors.ink },
  previewSub: { fontFamily: fonts.body, fontSize: 11, color: colors.inkSoft, marginTop: 2 },
  estimateNote: {
    flexDirection: 'row',
    gap: 10,
    alignItems: 'flex-start',
    backgroundColor: colors.sevSoonBg,
    borderRadius: 15,
    padding: 13,
  },
  estimateIcon: { fontSize: 14 },
  estimateText: { flex: 1, fontFamily: fonts.body, fontSize: 11.5, lineHeight: 17, color: colors.inkSoft },
  estimateBold: { fontFamily: fonts.bodyBold, color: colors.ink },
  locationCard: {
    flexDirection: 'row',
    gap: 12,
    alignItems: 'flex-start',
    backgroundColor: colors.card,
    borderWidth: 1.5,
    borderColor: colors.line,
    borderRadius: radius.xl,
    padding: 15,
    marginBottom: 9,
  },
  locationCardSelected: { backgroundColor: colors.selectedBg, borderColor: colors.mossGreen },
  locationIcon: { fontSize: 19 },
  locationTitle: { fontFamily: fonts.bodyBold, fontSize: 14, color: colors.ink },
  locationSub: { fontFamily: fonts.body, fontSize: 12, color: colors.inkSoft, marginTop: 2 },
  locationCoords: { fontFamily: fonts.mono, fontSize: 11, color: colors.inkSoft, marginTop: 6 },
  locationCheck: {
    width: 19,
    height: 19,
    borderRadius: 10,
    backgroundColor: colors.mossGreen,
    alignItems: 'center',
    justifyContent: 'center',
  },
  locationCheckText: { color: colors.onPine, fontFamily: fonts.bodyBold, fontSize: 11 },
  spinner: { marginBottom: space.sm },
  link: {
    fontFamily: fonts.bodySemiBold,
    color: colors.mossGreen,
    fontSize: 13,
    textDecorationLine: 'underline',
    marginBottom: space.sm,
  },
  manualRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 9 },
  input: {
    flex: 1,
    backgroundColor: colors.card,
    borderWidth: 1.5,
    borderColor: colors.line,
    borderRadius: 13,
    paddingVertical: 12,
    paddingHorizontal: 13,
    fontFamily: fonts.body,
    fontSize: 13,
    color: colors.ink,
  },
  emailOptInRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    backgroundColor: colors.card,
    borderWidth: 1.5,
    borderColor: colors.line,
    borderRadius: radius.md,
    padding: space.md,
    marginTop: space.md,
  },
  checkbox: {
    width: 22,
    height: 22,
    borderRadius: 6,
    borderWidth: 2,
    borderColor: colors.mossGreen,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkboxChecked: { backgroundColor: colors.mossGreen },
  checkboxMark: { color: colors.onPine, fontFamily: fonts.bodyBold, fontSize: 12 },
  emailOptInTitle: { fontFamily: fonts.bodyBold, fontSize: 13.5, color: colors.ink },
  emailOptInSub: { fontFamily: fonts.body, fontSize: 11.5, lineHeight: 16, color: colors.inkSoft, marginTop: 2 },
  findButton: {
    backgroundColor: colors.pine,
    borderRadius: 13,
    paddingVertical: 12,
    paddingHorizontal: 15,
    minWidth: 72,
    alignItems: 'center',
  },
  findButtonText: { fontFamily: fonts.bodyBold, color: colors.onPine, fontSize: 13 },
  hint: { fontFamily: fonts.body, fontSize: 12, color: colors.inkSoft, marginBottom: 16, lineHeight: 18 },
  privacyNote: { fontFamily: fonts.body, fontSize: 11.5, lineHeight: 17, color: colors.inkSoft, marginBottom: 16 },
  optionRow: {
    flexDirection: 'row',
    gap: 12,
    alignItems: 'center',
    backgroundColor: colors.card,
    borderWidth: 1.5,
    borderColor: colors.line,
    borderRadius: 15,
    padding: 13,
    marginBottom: 9,
  },
  optionRowSelected: { backgroundColor: colors.selectedBg, borderColor: colors.mossGreen },
  optionIcon: { fontSize: 18 },
  optionLabel: { fontFamily: fonts.bodyBold, fontSize: 13.5, color: colors.ink },
  optionDescription: { fontFamily: fonts.body, fontSize: 12, color: colors.inkSoft, marginTop: 2 },
  typeRow: { flexDirection: 'row', gap: 9, marginBottom: 11 },
  typeCard: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    backgroundColor: colors.card,
    borderWidth: 1.5,
    borderColor: colors.line,
    borderRadius: 15,
    padding: 11,
    paddingHorizontal: 12,
  },
  typeCardSelected: { backgroundColor: colors.selectedBg, borderColor: colors.mossGreen },
  typeIcon: { fontSize: 17 },
  typeLabel: { fontFamily: fonts.bodyBold, fontSize: 12.5, color: colors.ink },
  recapCard: {
    backgroundColor: colors.card,
    borderWidth: 1.5,
    borderColor: colors.line,
    borderRadius: radius.xl,
    overflow: 'hidden',
    marginBottom: 14,
  },
  recapRow: {
    flexDirection: 'row',
    gap: 11,
    alignItems: 'center',
    paddingVertical: 11,
    paddingHorizontal: 14,
    borderBottomWidth: 1,
    borderBottomColor: colors.line,
  },
  recapRowLast: { borderBottomWidth: 0 },
  recapKey: {
    width: 55,
    fontFamily: fonts.monoSemiBold,
    fontSize: 10.5,
    letterSpacing: 0.5,
    textTransform: 'uppercase',
    color: colors.inkSoft,
  },
  recapValue: { flex: 1, fontFamily: fonts.bodySemiBold, fontSize: 12.5, color: colors.ink },
  recapFoot: { fontFamily: fonts.body, fontSize: 12, lineHeight: 18, color: colors.inkSoft, marginBottom: 14 },
  notifRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: colors.card,
    borderWidth: 1.5,
    borderColor: colors.line,
    borderRadius: 15,
    padding: 13,
    paddingHorizontal: 14,
    marginBottom: 9,
  },
  notifTitle: { fontFamily: fonts.bodyBold, fontSize: 13.5, color: colors.ink },
  notifSub: { fontFamily: fonts.body, fontSize: 12, color: colors.inkSoft, marginTop: 2 },
  switch: { width: 42, height: 25, borderRadius: 13, backgroundColor: colors.line, justifyContent: 'center' },
  switchOn: { backgroundColor: colors.mossGreen },
  knob: { width: 19, height: 19, borderRadius: 10, backgroundColor: '#fff', marginLeft: 3 },
  knobOn: { marginLeft: 20 },
  lockedRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: colors.card,
    borderWidth: 1.5,
    borderColor: colors.line,
    borderStyle: 'dashed',
    borderRadius: 15,
    padding: 13,
    paddingHorizontal: 14,
    marginBottom: 15,
  },
  lockIcon: { fontSize: 15 },
  proTag: {
    fontFamily: fonts.monoSemiBold,
    fontSize: 10,
    letterSpacing: 1,
    textTransform: 'uppercase',
    color: colors.mossGreen,
  },
  includedTag: {
    fontFamily: fonts.bodySemiBold,
    fontSize: 11.5,
    color: colors.mossGreen,
  },
  trialCard: { backgroundColor: colors.pine, borderRadius: radius.xl, padding: 16 },
  trialHeadRow: { flexDirection: 'row', alignItems: 'center', gap: 9, marginBottom: 11 },
  trialEyebrow: {
    fontFamily: fonts.monoSemiBold,
    fontSize: 10,
    letterSpacing: 1,
    textTransform: 'uppercase',
    color: colors.mustard,
  },
  trialRule: { flex: 1, height: 1, backgroundColor: 'rgba(255,255,255,0.14)' },
  trialPrice: { fontFamily: fonts.bodySemiBold, fontSize: 11, color: colors.pineFoot },
  trialTitle: { fontFamily: fonts.heading, fontSize: 16, lineHeight: 20, color: colors.onPine, marginBottom: 10 },
  trialBullet: { fontFamily: fonts.body, fontSize: 12.5, lineHeight: 18, color: colors.pineFoot },
  trialCheck: { color: colors.mustard },
  trialCta: { backgroundColor: colors.mustard, borderRadius: 13, padding: 13, alignItems: 'center' },
  trialCtaText: { fontFamily: fonts.bodyBold, fontSize: 13.5, color: colors.pine },
});
