// OnboardingScreen.tsx
// Screens 2a-2d + 5c from the design handoff — the setup flow, rebuilt to
// match the new visual language after the rest of the app moved to it.
//
// Two deliberate departures from the mockup, both functional necessities:
//  - Watering method is one plain question (by hand, or turn it on and
//    let it run); the drip emitter details stay out of setup and default
//    to 12" / 12" / 0.5 GPH, editable in Settings.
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
  Image,
  Linking,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import * as Location from 'expo-location';
import { BED_SIZES, CropKey, SunExposure, WateringMethod } from '../engines/scheduleEngine';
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
import { recipePhoto } from '../content/recipePhotos';
import { OwlMark } from '../components/OwlMark';
import { cropPhoto } from '../cropPhotos';
import { GlyphIcon, IconName, LineIcon } from '../components/icons';
import { CROP_CATEGORY, CropCategory, cropInSentence, cropLabel, FREE_CROP_LIMIT, isOfferedCategory, isOfferedCrop, plantedBucketsFor } from '../cropMeta';
import { CropIcon, IconCircle, PillButton } from '../components/ui';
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
const SUN_OPTIONS: { key: SunExposure; icon: IconName; label: string; description: string }[] = [
  { key: 'full', icon: 'sun', label: 'Full sun all day', description: '6+ hours, no real shade' },
  { key: 'morning', icon: 'partSun', label: 'Morning sun, afternoon shade', description: 'Common in coastal fog areas' },
  { key: 'shade', icon: 'cloud', label: 'Mostly shade', description: 'Dappled or under 4 hrs direct' },
];
const WATER_OPTIONS: { key: WateringMethod; icon: IconName; label: string; description: string }[] = [
  { key: 'hand', icon: 'can', label: 'I water by hand', description: "Hose or watering can. We'll tell you how much." },
  { key: 'drip', icon: 'drop', label: 'I turn it on and let it run', description: "Drip line, soaker hose, or a timer. We'll tell you how long." },
];
const STEP_LABELS = ['seed', 'sprout', 'leaf', 'bloom'];

type Step = 'welcome' | 'crops' | 'payoff' | 'location' | 'space' | 'save' | 'email';

function StepDots({ current }: { current: 0 | 1 | 2 | 3 }) {
  return (
    <View style={styles.dotsWrap} accessibilityLabel={`Step ${current + 1} of 4`}>
      <View style={styles.barsRow}>
        {[0, 1, 2, 3].map((i) => (
          <View key={i} style={[styles.bar, i <= current && styles.barOn]} />
        ))}
      </View>
      <Text style={styles.dotsLabel}>
        {STEP_LABELS[current]} · step {current + 1} of 4
      </Text>
    </View>
  );
}

/** The welcome card's three promises. */
const WELCOME_CHIPS = ['Timed to your frost dates', 'Free to start', 'Made by a gardener'];

/** Card colors for the suggestion grid, in turn. */
const CARD_TINTS: { bg: string; text: string; sub: string }[] = [
  { bg: colors.pine, text: colors.onPine, sub: colors.pineFoot },
  { bg: colors.mustard, text: colors.ink, sub: colors.sevFyiText },
  { bg: colors.pea, text: colors.ink, sub: colors.peaInk },
  { bg: colors.blush, text: colors.ink, sub: colors.inkSoft },
];

/** "What sounds delicious?": the suggestions as photo cards, two across,
 * each with a + to add it (a check once added). */
function SuggestionCards({
  suggestions,
  isAdded,
  onToggle,
}: {
  suggestions: Suggestions;
  isAdded: (c: CropKey) => boolean;
  onToggle: (c: CropKey) => void;
}) {
  const nowGroups = [
    { title: 'Start indoors now', items: suggestions.indoors },
    { title: 'Plant outside now', items: suggestions.outside },
  ].filter((g) => g.items.length > 0);
  const nowCount = nowGroups.reduce((n, g) => n + g.items.length, 0);
  const groups = nowGroups.length > 0 ? nowGroups : suggestions.soon.length > 0 ? [{ title: 'Best to plant next', items: suggestions.soon }] : [];
  if (nowCount > 0 && nowCount < 4 && suggestions.soon.length > 0) groups.push({ title: 'Coming up', items: suggestions.soon });
  if (groups.length === 0) {
    return (
      <Text style={styles.suggestHint}>
        Nothing new to plant right now. Tap "Browse all crops" to pick anything you'd love to eat, and GardenWise will
        tell you when.
      </Text>
    );
  }
  let n = 0;
  return (
    <View style={{ gap: 14 }}>
      {groups.map((g) => (
        <View key={g.title} style={{ gap: 8 }}>
          {groups.length > 1 ? <Text style={styles.sectionLabel}>{g.title}</Text> : null}
          <View style={styles.cardGrid}>
            {g.items.map((item) => {
              const tint = CARD_TINTS[n++ % CARD_TINTS.length];
              const added = isAdded(item.crop);
              const photo = cropPhoto(item.crop);
              return (
                <TouchableOpacity
                  key={item.crop}
                  style={[styles.pickCard, { backgroundColor: tint.bg }]}
                  onPress={() => onToggle(item.crop)}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: added }}
                  accessibilityLabel={`${cropLabel(item.crop)}. ${item.reason}`}
                >
                  {photo ? <Image source={photo} style={styles.pickPhoto} accessibilityIgnoresInvertColors /> : null}
                  <View style={styles.pickFoot}>
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <Text style={[styles.pickName, { color: tint.text }]} numberOfLines={2}>
                        {cropLabel(item.crop)}
                      </Text>
                      <Text style={[styles.pickReason, { color: tint.sub }]} numberOfLines={3}>
                        {item.reason}
                      </Text>
                    </View>
                    <View
                      style={[
                        styles.pickBadge,
                        added
                          ? { backgroundColor: tint.bg === colors.pine ? colors.onPine : colors.pine, borderColor: 'transparent' }
                          : { borderColor: tint.text },
                      ]}
                    >
                      <LineIcon
                        name={added ? 'check' : 'plus'}
                        size={13}
                        strokeWidth={2.6}
                        color={added ? (tint.bg === colors.pine ? colors.pine : colors.onPine) : tint.text}
                      />
                    </View>
                  </View>
                </TouchableOpacity>
              );
            })}
          </View>
        </View>
      ))}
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
  proUnlocked,
  onWelcomeChange,
}: {
  existing: GardenProfile | null;
  onDone: (p: GardenProfile) => void;
  onCancel?: () => void;
  onOpenPaywall: () => void;
  /** Pro bought from the paywall during onboarding, before any garden was
   * saved. */
  proUnlocked?: { isPro: boolean; isLifetime: boolean } | null;
  /** Tells App when the green welcome card is up, so the strips above and
   * below the safe area turn green too instead of showing a pale bar. */
  onWelcomeChange?: (showing: boolean) => void;
}) {
  const isPro = !!(existing?.isPro || proUnlocked?.isPro);
  // A new garden starts with where it is, so the crop step can open on
  // what grows well there right now (most beginners don't know what to
  // pick). Editing a saved garden goes straight to its crops.
  const [step, setStep] = useState<Step>(existing ? 'crops' : 'welcome');
  useEffect(() => {
    onWelcomeChange?.(step === 'welcome');
  }, [step, onWelcomeChange]);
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
  // Raised bed vs in ground used to be asked here, but nothing reads it;
  // an existing garden keeps whatever it had.
  const gardenType = existing?.gardenType ?? 'raised';
  // Hand watering by default: it's what most beginners do, and a drip
  // default meant "Water the garden · 44 min" for someone with a can.
  const [method, setMethod] = useState<WateringMethod>(existing?.method ?? 'hand');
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
   * each list, then what's coming up), as not planted yet, like adding
   * them one by one. */
  function addStarterPicks() {
    if (!suggestions) return;
    const pool = [...suggestions.outside, ...suggestions.indoors, ...suggestions.soon].map((x) => x.crop);
    const room = isPro ? FREE_CROP_LIMIT : FREE_CROP_LIMIT - crops.size;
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
  const atFreeLimit = !isPro && crops.size >= FREE_CROP_LIMIT;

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
        method,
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
        isPro: isPro || undefined,
        isLifetime: proUnlocked?.isPro ? proUnlocked.isLifetime : existing?.isLifetime,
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
  const cropNames = cropList.map((c) => cropInSentence(c));
  const cropListText =
    cropNames.length === 0 ? 'crops' : cropNames.length === 1 ? cropNames[0] : `${cropNames.slice(0, -1).join(', ')} and ${cropNames[cropNames.length - 1]}`;
  const previewCrops = cropList.slice(0, FREE_CROP_LIMIT);
  // One short line per crop, the same one the suggestions list showed
  // ("Plant by Nov 18 · harvest in about 6 weeks"), or else the first
  // sentence of its planting advice.
  function payoffLine(c: CropKey): string {
    const s = suggestions && [...suggestions.outside, ...suggestions.indoors, ...suggestions.soon].find((x) => x.crop === c);
    if (s) return s.reason;
    const detail = plantingGuidanceFor(c, payoffFrost).detail;
    return detail.split(/(?<=\.)\s/)[0];
  }

  const suggestToggle = (
    <TouchableOpacity
      style={styles.suggestToggle}
      onPress={() => setShowSuggestions((v) => !v)}
      accessibilityRole="button"
    >
      <View style={{ flex: 1 }}>
        <Text style={styles.suggestSmall}>{showSuggestions ? 'Know what you want?' : 'Not sure?'}</Text>
        <Text style={styles.suggestLabel}>
          {showSuggestions ? 'Browse all crops' : 'See what grows well near you right now'}
        </Text>
      </View>
      <Text style={styles.suggestChevron}>›</Text>
    </TouchableOpacity>
  );

  return (
    <View style={styles.screen}>
      {step === 'welcome' ? (
        <ScrollView style={styles.welcome} contentContainerStyle={styles.welcomeContent}>
          <View style={styles.welcomeBrand}>
            <View style={styles.welcomeOwl}>
              <OwlMark size={46} />
            </View>
            <Text style={styles.welcomeName}>GardenWise</Text>
          </View>
          {recipePhoto('chard') ? (
            <Image source={recipePhoto('chard')!} style={styles.welcomePhoto} accessibilityLabel="Rainbow chard stems" />
          ) : null}
          <View style={{ gap: 8 }}>
            <Text style={styles.welcomeTitle}>Grow your own food.</Text>
            <Text style={styles.welcomeBody}>
              GardenWise tells you what thrives where you live, when to plant it, and how to keep it loaded with food
              all season.
            </Text>
          </View>
          <View style={styles.welcomeChips}>
            {WELCOME_CHIPS.map((c) => (
              <View key={c} style={styles.welcomeChip}>
                <LineIcon name="check" size={14} color={colors.mustard} strokeWidth={2.6} />
                <Text style={styles.welcomeChipText}>{c}</Text>
              </View>
            ))}
          </View>
          <View style={styles.spacer} />
          <PillButton variant="cream" label="Find my garden" onPress={() => setStep('location')} />
        </ScrollView>
      ) : null}
      <ScrollView
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        style={step === 'welcome' ? styles.hidden : undefined}
      >
        {step !== 'payoff' && step !== 'welcome' && (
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
                // Browsing all crops came from the suggestions, so Back
                // returns there first, then to the location step.
                <TouchableOpacity
                  onPress={() => (showSuggestions ? setStep('location') : setShowSuggestions(true))}
                  accessibilityRole="button"
                >
                  <Text style={styles.back}>‹ Back</Text>
                </TouchableOpacity>
              )}
            </View>
            <Text style={styles.eyebrow}>{location?.label ?? 'Your crops'}</Text>
            <Text style={styles.h1}>What sounds delicious?</Text>
            <Text style={styles.sub}>
              {showSuggestions && location
                ? `These grow well near you now.${isPro ? '' : ` Pick up to ${FREE_CROP_LIMIT}.`}`
                : "Pick a few foods you'd love to eat from your garden. We'll show you when and how to grow each one."}
            </Text>
            {!isPro ? (
              <View style={styles.countChip}>
                <Text style={styles.countChipText}>
                  {crops.size === 0
                    ? `Start with up to ${FREE_CROP_LIMIT}. Change them anytime.`
                    : `${crops.size} of ${FREE_CROP_LIMIT} picked · change them anytime`}
                </Text>
              </View>
            ) : null}

            {!showSuggestions ? suggestToggle : null}

            {showSuggestions ? (
              <View style={styles.suggestPanel}>
                {!location ? (
                  <>
                    <Text style={styles.suggestHint}>First, where's your garden?</Text>
                    <TouchableOpacity style={styles.locationCard} onPress={useMyLocation} accessibilityRole="button">
                      <IconCircle name="pin" size={42} />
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
                    {(isPro || crops.size < FREE_CROP_LIMIT) &&
                    [...suggestions.outside, ...suggestions.indoors, ...suggestions.soon].some((x) => !crops.has(x.crop)) ? (
                      <PillButton
                        small
                        variant="outline"
                        icon="sparkle"
                        onPress={addStarterPicks}
                        style={{ alignSelf: 'flex-start' }}
                        label={
                          crops.size === 0 || isPro
                            ? `Add ${FREE_CROP_LIMIT} easy picks for me`
                            : `Fill my last ${FREE_CROP_LIMIT - crops.size === 1 ? 'spot' : `${FREE_CROP_LIMIT - crops.size} spots`} with easy picks`
                        }
                      />
                    ) : null}
                    <SuggestionCards suggestions={suggestions} isAdded={(c) => crops.has(c)} onToggle={toggleSuggested} />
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
              <GlyphIcon glyph={CATEGORY_OPTIONS.find((o) => o.key === category)!.icon} size={18} color={colors.pine} />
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
                      <GlyphIcon glyph={opt.icon} size={18} color={colors.pine} />
                      <Text style={sel ? styles.categoryMenuLabelSelected : styles.categoryMenuLabel}>
                        {opt.label}
                      </Text>
                      {sel ? <LineIcon name="check" size={16} color={colors.pine} strokeWidth={2.4} /> : null}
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
                        <LineIcon name="check" size={15} color={colors.onPine} strokeWidth={2.4} />
                        <Text style={styles.markPlantedButtonText}>Just planted it? Mark as planted today</Text>
                      </TouchableOpacity>
                    ) : null}
                  </View>
                );
              })}
            </View>

            {!isPro && (
              <TouchableOpacity style={styles.proBanner} onPress={onOpenPaywall} accessibilityRole="button">
                <IconCircle name="lock" size={38} bg={colors.mustard} color={colors.ink} />
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={styles.proBannerTitle}>Grow more than {FREE_CROP_LIMIT} crops</Text>
                  <Text style={styles.proBannerSub}>Every crop you want · $2.99/mo</Text>
                </View>
                <View style={styles.proBannerCta}>
                  <Text style={styles.proBannerCtaText}>Try free</Text>
                </View>
              </TouchableOpacity>
            )}

            <View style={styles.spacer} />
            <PillButton
              onPress={() => setStep('payoff')}
              disabled={!step0Valid}
              label={`Continue${crops.size > 0 ? ` with ${crops.size} ${crops.size === 1 ? 'crop' : 'crops'}` : ''}`}
            />
          </>
        )}

        {step === 'payoff' && (
          <>
            {/* No step bars on this page, so the title starts lower to
                match the other steps instead of crowding the top. */}
            <Text style={[styles.eyebrow, { marginTop: 40 }]}>Here's the idea</Text>
            <Text style={styles.h1}>Your first month of growing, planned</Text>
            <Text style={styles.sub}>
              {location && payoffFrost
                ? `Built from your ${cropListText} and the weather history for ${location.label}.`
                : `Built from your ${cropListText} alone. A couple more questions make the dates exact for your yard.`}
            </Text>

            <View style={styles.payoffCard}>
              <Text style={styles.chartCaption}>What's next</Text>
              <View>
                {previewCrops.length > 0 ? (
                  previewCrops.map((c, idx) => (
                    <View key={c} style={[styles.previewRow, idx > 0 && styles.previewBorder]}>
                      <CropIcon crop={c} size={48} />
                      <View style={{ flex: 1, minWidth: 0 }}>
                        <Text style={styles.previewCrop}>{cropLabel(c)}</Text>
                        {(plantedWeeks[c] ?? 'w2') === 'w0' ? (
                          <>
                            <Text style={styles.previewTitle}>{plantingGuidanceFor(c, payoffFrost).headline}</Text>
                            <Text style={styles.previewSub}>{payoffLine(c)}</Text>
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
              <LineIcon name="pin" size={18} color={colors.pine} />
              <Text style={styles.estimateText}>
                These dates are estimates until GardenWise knows where you garden.{' '}
                <Text style={styles.estimateBold}>Your frost date can move them by up to 5 weeks.</Text>
              </Text>
            </View>
            ) : null}

            <View style={styles.spacer} />
            {/* A new garden already gave its location (the first step); an
                edit confirms it next. */}
            <PillButton label="Continue" onPress={() => setStep(existing ? 'location' : 'space')} />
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
              <IconCircle name="pin" size={42} bg={location ? colors.pine : colors.selectedBg} color={location ? colors.onPine : colors.pine} />
              <View style={{ flex: 1 }}>
                <Text style={styles.locationTitle}>
                  {location ? location.label : locating ? 'Locating…' : 'Use my location'}
                </Text>
                <Text style={styles.locationSub}>
                  {location ? 'Tap to change' : "We'll ask your permission, or you can type it instead"}
                </Text>
                {profileWeatherChips(location)}
              </View>
              {location ? <IconCircle name="check" size={26} bg={colors.pine} color={colors.onPine} /> : null}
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
                  <IconCircle name={s.icon} size={42} bg={sel ? colors.pine : colors.selectedBg} color={sel ? colors.onPine : colors.pine} />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.optionLabel}>{s.label}</Text>
                    <Text style={styles.optionDescription}>{s.description}</Text>
                  </View>
                </TouchableOpacity>
              );
            })}

            <View style={styles.spacer} />
            <PillButton label="Continue" onPress={() => setStep(existing ? 'space' : 'crops')} disabled={!step1Valid} />
          </>
        )}

        {step === 'space' && (
          <>
            <View style={styles.topRow}>
              <TouchableOpacity onPress={() => setStep(existing ? 'location' : 'payoff')} accessibilityRole="button">
                <Text style={styles.back}>‹ Back</Text>
              </TouchableOpacity>
            </View>
            <Text style={styles.eyebrow}>Watering</Text>
            <Text style={styles.h1}>How do you water?</Text>
            <Text style={styles.sub}>So your watering reminders say the right thing.</Text>

            {WATER_OPTIONS.map((o) => {
              const sel = method === o.key;
              return (
                <TouchableOpacity
                  key={o.key}
                  style={[styles.optionRow, sel && styles.optionRowSelected]}
                  onPress={() => setMethod(o.key)}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: sel }}
                >
                  <IconCircle name={o.icon} size={42} bg={sel ? colors.pine : colors.selectedBg} color={sel ? colors.onPine : colors.pine} />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.optionLabel}>{o.label}</Text>
                    <Text style={styles.optionDescription}>{o.description}</Text>
                  </View>
                </TouchableOpacity>
              );
            })}
            <Text style={styles.recapFoot}>You can change this anytime in Settings.</Text>

            <View style={styles.spacer} />
            <PillButton label="Continue" onPress={() => setStep('save')} />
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
                : 'Your plan is ready and saves to your phone.'}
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
              <View style={styles.includedTagRow}>
                <LineIcon name="check" size={14} color={colors.pine} strokeWidth={2.4} />
                <Text style={styles.includedTag}>Included</Text>
              </View>
            </View>

            <TouchableOpacity style={styles.trialCard} onPress={onOpenPaywall} accessibilityRole="button">
              <View style={styles.trialHeadRow}>
                <Text style={styles.trialEyebrow}>GardenWise Pro</Text>
                <View style={styles.trialRule} />
                <Text style={styles.trialPrice}>$2.99/mo</Text>
              </View>
              <Text style={styles.trialTitle}>Try Pro free for 14 days</Text>
              <View style={{ gap: 6, marginBottom: 13 }}>
                <View style={styles.trialBulletRow}>
                  <LineIcon name="check" size={15} color={colors.mustard} strokeWidth={2.4} />
                  <Text style={styles.trialBullet}>Grow as many crops as you like</Text>
                </View>
                <View style={styles.trialBulletRow}>
                  <LineIcon name="check" size={15} color={colors.mustard} strokeWidth={2.4} />
                  <Text style={styles.trialBullet}>Room for the whole garden: veggies, herbs, berries and trees</Text>
                </View>
                <View style={styles.trialBulletRow}>
                  <LineIcon name="check" size={15} color={colors.mustard} strokeWidth={2.4} />
                  <Text style={styles.trialBullet}>Supports an independent app</Text>
                </View>
              </View>
              <View style={styles.trialCta}>
                <Text style={styles.trialCtaText}>Start free trial</Text>
              </View>
            </TouchableOpacity>

            <View style={styles.spacer} />
            <PillButton label="See your growing plan" onPress={() => setStep('email')} />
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
              style={[styles.input, { flex: 0 }]}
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
                {emailOptIn ? <LineIcon name="check" size={15} color={colors.onPine} strokeWidth={2.6} /> : null}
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
            <PillButton
              label="Save and finish"
              onPress={() => finish(sun ?? 'full', location, email, emailOptIn)}
              disabled={!emailValid}
              busy={saving}
            />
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
  // The suggestions view replaces the full catalog until "Browse all crops".
  hidden: { display: 'none' },
  screen: { flex: 1, backgroundColor: colors.paper },
  content: { flexGrow: 1, paddingHorizontal: 20, paddingTop: 14, paddingBottom: 28 },
  topRow: { minHeight: 20, marginBottom: 6, justifyContent: 'center' },
  back: { fontFamily: fonts.bodyBold, fontSize: 14, color: colors.pine },

  welcome: { flex: 1, backgroundColor: colors.pine },
  welcomeContent: { flexGrow: 1, paddingHorizontal: 24, paddingTop: 14, paddingBottom: 20, gap: 16 },
  welcomeBrand: { alignItems: 'center', gap: 8 },
  welcomeOwl: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: colors.iconCream,
    alignItems: 'center',
    justifyContent: 'center',
  },
  welcomeName: { fontFamily: fonts.heading, fontSize: 26, color: colors.onPine },
  welcomePhoto: {
    alignSelf: 'center',
    width: 236,
    height: 250,
    borderTopLeftRadius: 118,
    borderTopRightRadius: 118,
    borderBottomLeftRadius: 28,
    borderBottomRightRadius: 28,
  },
  welcomeTitle: { fontFamily: fonts.heading, fontSize: 38, lineHeight: 41, color: colors.onPine, textAlign: 'center' },
  welcomeBody: { fontFamily: fonts.body, fontSize: 15.5, lineHeight: 22, color: colors.pineFoot, textAlign: 'center' },
  // Plain lines with a check, not outlined pills, so they don't read as buttons.
  welcomeChips: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', columnGap: 14, rowGap: 6 },
  welcomeChip: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  welcomeChipText: { fontFamily: fonts.bodyBold, fontSize: 12.5, color: colors.onPine },

  dotsWrap: { marginBottom: 18, gap: 8 },
  barsRow: { flexDirection: 'row', gap: 6 },
  bar: { flex: 1, height: 5, borderRadius: 3, backgroundColor: colors.line },
  barOn: { backgroundColor: colors.pine },
  dotsLabel: { fontFamily: fonts.bodyBold, fontSize: 11.5, letterSpacing: 0.7, textTransform: 'uppercase', color: colors.inkSoft },

  eyebrow: { fontFamily: fonts.bodyBold, fontSize: 13, color: colors.pine, marginBottom: 4 },
  h1: { fontFamily: fonts.heading, fontSize: 36, lineHeight: 39, color: colors.ink },
  sub: { fontFamily: fonts.body, fontSize: 15, lineHeight: 22, color: colors.inkSoft, marginTop: 8, marginBottom: 12 },
  sectionLabel: {
    fontFamily: fonts.bodyBold,
    fontSize: 12,
    letterSpacing: 0.7,
    textTransform: 'uppercase',
    color: colors.inkSoft,
    marginTop: 18,
    marginBottom: 8,
  },
  countChip: {
    alignSelf: 'flex-start',
    backgroundColor: colors.mustard,
    borderRadius: radius.pill,
    paddingVertical: 6,
    paddingHorizontal: 13,
    marginBottom: 14,
  },
  countChipText: { fontFamily: fonts.bodyBold, fontSize: 13, color: colors.ink },

  suggestToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderWidth: 2,
    borderStyle: 'dashed',
    borderColor: colors.pine,
    borderRadius: 20,
    paddingVertical: 12,
    paddingHorizontal: 14,
    marginTop: 4,
    marginBottom: 14,
  },
  suggestSmall: { fontFamily: fonts.body, fontSize: 13, color: colors.inkSoft },
  suggestLabel: { fontFamily: fonts.bodyBold, fontSize: 15, color: colors.pine, marginTop: 1 },
  suggestChevron: { fontFamily: fonts.body, fontSize: 22, color: colors.pine },
  suggestPanel: { gap: 12, marginBottom: 14 },
  suggestHint: { fontFamily: fonts.body, fontSize: 14, lineHeight: 20, color: colors.inkSoft },
  suggestLoading: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10 },

  cardGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  pickCard: { width: '47.9%', borderRadius: 22, padding: 12, gap: 10 },
  pickPhoto: {
    width: '100%',
    height: 116,
    borderTopLeftRadius: 60,
    borderTopRightRadius: 60,
    borderBottomLeftRadius: 14,
    borderBottomRightRadius: 14,
    backgroundColor: colors.line,
  },
  pickFoot: { flexDirection: 'row', alignItems: 'flex-end', gap: 8 },
  pickName: { fontFamily: fonts.heading, fontSize: 21, lineHeight: 23 },
  pickReason: { fontFamily: fonts.body, fontSize: 12, lineHeight: 16, marginTop: 3 },
  pickBadge: {
    width: 26,
    height: 26,
    borderRadius: 13,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },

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
    marginBottom: 10,
  },
  categoryDropdownLabel: { flex: 1, fontFamily: fonts.bodyBold, fontSize: 14.5, color: colors.ink },
  categoryDropdownChevron: { fontFamily: fonts.bodyBold, fontSize: 13, color: colors.inkSoft },
  categoryMenu: { backgroundColor: colors.card, borderRadius: 20, overflow: 'hidden', marginBottom: 10 },
  categoryMenuItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 13,
    paddingHorizontal: 16,
    borderBottomWidth: 1,
    borderBottomColor: colors.line,
  },
  categoryMenuItemLast: { borderBottomWidth: 0 },
  categoryMenuItemSelected: { backgroundColor: colors.selectedBg },
  categoryMenuLabel: { flex: 1, fontFamily: fonts.bodySemiBold, fontSize: 14.5, color: colors.ink },
  categoryMenuLabelSelected: { flex: 1, fontFamily: fonts.bodyBold, fontSize: 14.5, color: colors.pine },

  cropGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  cropCard: {
    width: '48.4%',
    backgroundColor: colors.card,
    borderRadius: 20,
    paddingVertical: 14,
    paddingHorizontal: 12,
    alignItems: 'center',
    gap: 8,
  },
  cropCardLocked: { opacity: 0.6 },
  cropLabelRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  cropLabel: { fontFamily: fonts.bodyBold, fontSize: 14, color: colors.ink },
  cropCardExpanded: {
    width: '100%',
    backgroundColor: colors.selectedBg,
    borderWidth: 2,
    borderColor: colors.pine,
    borderRadius: 20,
    padding: 14,
    gap: 10,
  },
  cropCardExpandedHeader: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  cropLabelExpanded: { flex: 1, fontFamily: fonts.bodyBold, fontSize: 15.5, color: colors.ink },
  bucketPrompt: { fontFamily: fonts.bodyBold, fontSize: 13, color: colors.ink },
  pillRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  pill: { borderWidth: 1.5, borderColor: colors.ink, borderRadius: radius.pill, paddingVertical: 6, paddingHorizontal: 11 },
  pillSelected: { backgroundColor: colors.pine, borderColor: colors.pine },
  pillText: { fontFamily: fonts.bodyBold, fontSize: 12.5, color: colors.ink },
  pillTextSelected: { fontFamily: fonts.bodyBold, fontSize: 12.5, color: colors.onPine },
  markPlantedButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: colors.pine,
    borderRadius: radius.pill,
    paddingVertical: 10,
  },
  markPlantedButtonText: { fontFamily: fonts.bodyBold, fontSize: 13, color: colors.onPine },

  proBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: colors.pine,
    borderRadius: 20,
    paddingVertical: 12,
    paddingLeft: 14,
    paddingRight: 12,
    marginTop: 16,
  },
  proBannerTitle: { fontFamily: fonts.bodyBold, fontSize: 14.5, color: colors.onPine },
  proBannerSub: { fontFamily: fonts.body, fontSize: 12.5, color: colors.pineFoot, marginTop: 1 },
  proBannerCta: { backgroundColor: colors.mustard, borderRadius: radius.pill, paddingVertical: 7, paddingHorizontal: 13 },
  proBannerCtaText: { fontFamily: fonts.bodyBold, fontSize: 13, color: colors.ink },

  spacer: { flex: 1, minHeight: 8 },
  skipText: { fontFamily: fonts.bodyBold, fontSize: 14, color: colors.inkSoft, textAlign: 'center', paddingVertical: 14 },
  privacyLink: { fontFamily: fonts.bodySemiBold, fontSize: 12.5, color: colors.inkSoft, textDecorationLine: 'underline' },

  payoffCard: { backgroundColor: colors.card, borderRadius: 24, paddingHorizontal: 18, paddingTop: 18, paddingBottom: 6, marginTop: 8 },
  chartCaption: { fontFamily: fonts.bodyBold, fontSize: 12, letterSpacing: 0.7, textTransform: 'uppercase', color: colors.pine, marginBottom: 4 },
  previewRow: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 14 },
  previewBorder: { borderTopWidth: 1, borderTopColor: colors.line },
  previewCrop: { fontFamily: fonts.heading, fontSize: 19, lineHeight: 23, color: colors.ink },
  previewTitle: { fontFamily: fonts.bodyBold, fontSize: 14.5, lineHeight: 20, color: colors.pine, marginTop: 2 },
  previewSub: { fontFamily: fonts.body, fontSize: 14, lineHeight: 20, color: colors.inkSoft, marginTop: 2 },
  estimateNote: { flexDirection: 'row', gap: 10, alignItems: 'flex-start', backgroundColor: colors.selectedBg, borderRadius: 18, padding: 14, marginTop: 12 },
  estimateText: { flex: 1, fontFamily: fonts.body, fontSize: 13.5, lineHeight: 19, color: colors.ink },
  estimateBold: { fontFamily: fonts.bodyBold },

  locationCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: colors.card,
    borderWidth: 2,
    borderColor: colors.card,
    borderRadius: 20,
    padding: 14,
    marginTop: 4,
  },
  locationCardSelected: { borderColor: colors.pine, backgroundColor: colors.selectedBg },
  locationTitle: { fontFamily: fonts.bodyBold, fontSize: 15.5, color: colors.ink },
  locationSub: { fontFamily: fonts.body, fontSize: 13, lineHeight: 18, color: colors.inkSoft, marginTop: 1 },
  locationCoords: { fontFamily: fonts.bodySemiBold, fontSize: 12, color: colors.inkSoft, marginTop: 3 },
  spinner: { marginTop: 10 },
  link: { fontFamily: fonts.bodyBold, fontSize: 14, color: colors.pine, textDecorationLine: 'underline', marginTop: 12 },
  manualRow: { flexDirection: 'row', gap: 8, marginTop: 12 },
  input: {
    flex: 1,
    fontFamily: fonts.body,
    fontSize: 15.5,
    color: colors.ink,
    backgroundColor: colors.card,
    borderWidth: 1.5,
    borderColor: colors.line,
    borderRadius: 16,
    paddingHorizontal: 14,
    paddingVertical: 13,
  },
  findButton: { backgroundColor: colors.pine, borderRadius: radius.pill, paddingHorizontal: 20, justifyContent: 'center' },
  findButtonText: { fontFamily: fonts.bodyBold, fontSize: 15, color: colors.onPine },
  hint: { fontFamily: fonts.body, fontSize: 13, lineHeight: 18, color: colors.clay, marginTop: 10 },
  privacyNote: { fontFamily: fonts.body, fontSize: 12.5, lineHeight: 18, color: colors.inkSoft, marginTop: 12 },

  optionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: colors.card,
    borderWidth: 2,
    borderColor: colors.card,
    borderRadius: 20,
    paddingVertical: 12,
    paddingHorizontal: 14,
    marginBottom: 10,
  },
  optionRowSelected: { borderColor: colors.pine, backgroundColor: colors.selectedBg },
  optionLabel: { fontFamily: fonts.bodyBold, fontSize: 15, color: colors.ink },
  optionDescription: { fontFamily: fonts.body, fontSize: 13, lineHeight: 18, color: colors.inkSoft, marginTop: 1 },
  recapFoot: { fontFamily: fonts.body, fontSize: 13, color: colors.inkSoft, marginTop: 4 },

  notifRow: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: colors.card, borderRadius: 20, padding: 16, marginTop: 4 },
  notifTitle: { fontFamily: fonts.bodyBold, fontSize: 15, color: colors.ink },
  notifSub: { fontFamily: fonts.body, fontSize: 13, lineHeight: 18, color: colors.inkSoft, marginTop: 2 },
  switch: { width: 50, height: 30, borderRadius: 15, backgroundColor: colors.line, padding: 3, justifyContent: 'center' },
  switchOn: { backgroundColor: colors.pine },
  knob: { width: 24, height: 24, borderRadius: 12, backgroundColor: colors.card },
  knobOn: { alignSelf: 'flex-end' },
  lockedRow: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: colors.card, borderRadius: 20, padding: 16, marginTop: 10 },
  includedTagRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  includedTag: { fontFamily: fonts.bodyBold, fontSize: 13, color: colors.pine },

  trialCard: { backgroundColor: colors.pine, borderRadius: 24, padding: 18, marginTop: 12 },
  trialHeadRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 8 },
  trialEyebrow: { fontFamily: fonts.bodyBold, fontSize: 12, letterSpacing: 0.7, textTransform: 'uppercase', color: colors.mustard },
  trialRule: { flex: 1, height: 1, backgroundColor: 'rgba(246,235,221,0.25)' },
  trialPrice: { fontFamily: fonts.bodyBold, fontSize: 13, color: colors.onPine },
  trialTitle: { fontFamily: fonts.heading, fontSize: 26, lineHeight: 30, color: colors.onPine, marginBottom: 10 },
  trialBulletRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  trialBullet: { flex: 1, fontFamily: fonts.body, fontSize: 14, lineHeight: 19, color: colors.pineFoot },
  trialCta: { backgroundColor: colors.mustard, borderRadius: radius.pill, paddingVertical: 13, alignItems: 'center' },
  trialCtaText: { fontFamily: fonts.bodyBold, fontSize: 15, color: colors.ink },

  emailOptInRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, backgroundColor: colors.card, borderRadius: 20, padding: 16, marginTop: 12 },
  checkbox: {
    width: 26,
    height: 26,
    borderRadius: 8,
    borderWidth: 2,
    borderColor: colors.ink,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 1,
  },
  checkboxChecked: { backgroundColor: colors.pine, borderColor: colors.pine },
  emailOptInTitle: { fontFamily: fonts.bodyBold, fontSize: 15, color: colors.ink },
  emailOptInSub: { fontFamily: fonts.body, fontSize: 13, lineHeight: 18, color: colors.inkSoft, marginTop: 2 },
});
