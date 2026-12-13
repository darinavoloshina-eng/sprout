import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as StoreReview from 'expo-store-review';
import * as Notifications from 'expo-notifications';
import { reviewMomentKind } from './src/reviewPrompt';
import { Linking, SafeAreaView, StatusBar, StyleSheet } from 'react-native';
import { useFonts } from 'expo-font';
import { DMSerifDisplay_400Regular } from '@expo-google-fonts/dm-serif-display';
import { DMSans_400Regular, DMSans_500Medium, DMSans_600SemiBold, DMSans_700Bold } from '@expo-google-fonts/dm-sans';
import SplashScreen, { SplashFadeOut } from './src/screens/SplashScreen';
import RecipeScreen from './src/screens/RecipeScreen';
import { formatDollars, pickValue } from './src/engines/kitchenEngine';
import NicePickScreen from './src/screens/NicePickScreen';
import { recipeById, recipeFor, recipesFor } from './src/content/recipes';
import OnboardingScreen from './src/screens/OnboardingScreen';
import HomeScreen from './src/screens/HomeScreen';
import TriageScreen from './src/screens/TriageScreen';
import SeedStartingGuideScreen from './src/screens/SeedStartingGuideScreen';
import SoilGuideScreen from './src/screens/SoilGuideScreen';
import MyGardenScreen from './src/screens/MyGardenScreen';
import EditCropsScreen from './src/screens/EditCropsScreen';
import EditLocationScreen from './src/screens/EditLocationScreen';
import PlantDetailScreen from './src/screens/PlantDetailScreen';
import SettingsScreen from './src/screens/SettingsScreen';
import DeleteAccountScreen from './src/screens/DeleteAccountScreen';
import LogScreen from './src/screens/LogScreen';
import AddHarvestScreen from './src/screens/AddHarvestScreen';
import CalendarScreen from './src/screens/CalendarScreen';
import PaywallScreen from './src/screens/PaywallScreen';
import ProWelcomeScreen from './src/screens/ProWelcomeScreen';
import SeasonRecapScreen from './src/screens/SeasonRecapScreen';
import { clearProfile, loadProfile, saveProfile } from './src/api/storage';
import { deletePhotoFile, photoUri, pickPlantPhoto } from './src/api/photos';
import { CropNote, GardenProfile, PlantPhoto } from './src/types';
import { CropKey } from './src/engines/scheduleEngine';
import {
  currentSeedStep,
  effectiveBackdate,
  effectiveBucket,
  isRestingPerennial,
  isTaskComplete,
  plantedAgoLabel,
  fertilizerFor,
  nextFeeding,
  SeedStep,
  seedStepTask,
} from './src/engines/taskEngine';
import { formatWeightLbs, UnitSystem } from './src/utils/units';
import { colors } from './src/theme';
import { cropLabel, cropIcon as getCropIcon, CropCategory } from './src/cropMeta';
import { BUCKET_LABEL, NEXT_ACTION, RESTING_ACTION, SEASON_SHAPE, STAGE_HEADLINE } from './src/plantStageContent';
import { plantingGuidanceFor, seedStartPlan } from './src/engines/plantingGuide';
import { isPerennial } from './src/engines/recipeEngine';
import { seasonNote } from './src/engines/seasonFit';
import { useFrostDates } from './src/hooks/useFrostDates';
import { syncNudges } from './src/notifications';
import { useToday } from './src/hooks/useToday';
import { syncGarden, unsyncGarden } from './src/api/gardenSync';
import { planNudges } from './src/engines/nudgeEngine';
import {
  fetchCurrentEntitlement,
  initPurchases,
  isConfigured as isPurchasesConfigured,
  onEntitlementChange,
} from './src/purchases';
import { TabKey } from './src/components/ui';

type Screen =
  | 'splash'
  | 'onboarding'
  | 'home'
  | 'triage'
  | 'garden'
  | 'editCrops'
  | 'editLocation'
  | 'plant'
  | 'settings'
  | 'deleteAccount'
  | 'log'
  | 'addHarvest'
  | 'seedGuide'
  | 'soilGuide'
  | 'calendar'
  | 'recipe'
  | 'nicePick';

function sameDay(a: Date, b: Date) {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}

function plantDetailProps(profile: GardenProfile, crop: CropKey) {
  const bucket = effectiveBucket(profile, crop);
  const notPlanted = bucket === 'w0';
  const guidance = notPlanted ? plantingGuidanceFor(crop, profile.frostDates) : null;
  // A frost-tender crop out of season (planted late, or frost has ended it)
  // gets an honest note instead of the usual growth tip (see seasonFit).
  const season = notPlanted ? null : seasonNote(profile, crop);
  // A crop being started from seed headlines whichever of its steps is due
  // (or coming up) instead of the single "plant around ..." date.
  const seedStep = notPlanted ? currentSeedStep(profile, crop) : null;
  const shortDate = (d: Date) => d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  const stage = seedStep
    ? seedStep.upcoming
      ? `${seedStep.task.title} on ${shortDate(seedStep.date)}`
      : seedStep.task.title
    : notPlanted
      ? guidance!.headline
      : season?.headline ?? STAGE_HEADLINE[crop]?.[bucket] ?? '';
  // The full three-step timeline — computed ignoring skipIndoorStart, so a
  // skipped crop still shows the card (collapsed) with a way to undo it.
  const plan = notPlanted ? seedStartPlan(crop, profile.frostDates) : null;
  const seedSteps = plan
    ? (
        [
          ['start', plan.startIndoors],
          ['harden', plan.hardenOff],
          ['transplant', plan.transplant],
        ] as [SeedStep, Date][]
      ).map(([step, date]) => {
        const task = seedStepTask(crop, plan, step);
        return { title: task.title, dateLabel: shortDate(date), done: !!isTaskComplete(profile, task.id) };
      })
    : undefined;
  // The precise elapsed time (see taskEngine.ts's plantedAgoLabel) when a
  // real planted date is tracked, same as My Garden — falls back to the
  // coarse bucket/backdate label otherwise, so this header doesn't show
  // "8+ WKS AGO" for a crop the rest of the app already knows was planted
  // years ago.
  const bucketLabel = (plantedAgoLabel(profile, crop) ?? BUCKET_LABEL[effectiveBackdate(profile, crop)]).toUpperCase();
  const units: UnitSystem = profile.units ?? 'imperial';

  const cropLbs = (profile.harvests ?? [])
    .filter((h) => h.crop === crop)
    .reduce((sum, h) => sum + h.weightLbs, 0);
  // What this crop's picks would cost at the store (kitchenEngine).
  const cropValue = (profile.harvests ?? [])
    .filter((h) => h.crop === crop)
    .reduce((sum, h) => sum + pickValue(h), 0);
  // A task's id is always scoped with the crop it's for (alert-<crop>-...,
  // succession-<crop>-..., feed-<crop>-..., plant-<crop>-...) — no CropKey
  // contains a hyphen, so this substring match can't cross-match another
  // crop sharing a name prefix.
  const cropTaskCount = Object.keys(profile.taskCompletions ?? {}).filter((id) =>
    id.includes(`-${crop}-`)
  ).length;

  const cropPhotos = (profile.photos ?? [])
    .filter((p) => p.crop === crop)
    .sort((a, b) => new Date(a.dateISO).getTime() - new Date(b.dateISO).getTime());
  // One tile per calendar day — a same-day retake replaces, it doesn't add
  // a second tile (day-since-first-photo would collide otherwise).
  const byDay = new Map<string, PlantPhoto>();
  for (const p of cropPhotos) byDay.set(p.dateISO.slice(0, 10), p);
  const dayPhotos = Array.from(byDay.values());

  const today = new Date();
  const todaysPhoto = dayPhotos.find((p) => sameDay(new Date(p.dateISO), today));
  const firstPhotoDate = dayPhotos[0] ? new Date(dayPhotos[0].dateISO) : null;

  const timeline = firstPhotoDate
    ? dayPhotos.slice(-5).map((p) => ({
        day: Math.round((new Date(p.dateISO).getTime() - firstPhotoDate.getTime()) / 86400000) + 1,
        uri: photoUri(p.uri) ?? undefined,
      }))
    : [];

  const photoCountLabel =
    dayPhotos.length > 0 && firstPhotoDate
      ? `${dayPhotos.length} photo${dayPhotos.length === 1 ? '' : 's'} since ${firstPhotoDate.toLocaleDateString(
          undefined,
          { month: 'short', day: 'numeric' }
        )}`
      : 'No photos yet';

  // Newest first — a note from last season is still worth seeing, but this
  // year's is what you're most likely looking for.
  const cropNotes = (profile.notes ?? [])
    .filter((n) => n.crop === crop)
    .sort((a, b) => new Date(b.dateISO).getTime() - new Date(a.dateISO).getTime());

  return {
    cropName: cropLabel(crop),
    cropIcon: getCropIcon(crop),
    crop,
    metaLine: notPlanted ? stage.toUpperCase() : `${bucketLabel} · ${stage.toUpperCase()}`,
    instructionTitle: stage,
    // A step that's still weeks away isn't "this week" (TestFlight note
    // 2026-11-20: celery said to sow indoors now, with the date in December).
    instructionDetail: seedStep
      ? seedStep.upcoming
        ? `Nothing to do until ${shortDate(seedStep.date)}. We'll remind you.`
        : seedStep.task.detail
      : notPlanted
        ? guidance!.detail
        : season?.detail ??
          (isRestingPerennial(profile, crop, today) ? RESTING_ACTION[crop] : undefined) ??
          NEXT_ACTION[crop]?.[bucket] ??
          '',
    seedSteps,
    seedStartSkipped: !!profile.skipIndoorStart?.includes(crop),
    fertilizer: fertilizerFor(crop),
    feedingDue: (() => {
      const next = nextFeeding(profile, crop, today);
      return !!next && next.getTime() <= today.getTime();
    })(),
    feedingWhen: (() => {
      const next = nextFeeding(profile, crop, today);
      if (!next) return null;
      if (next.getTime() < new Date(today.getFullYear(), today.getMonth(), today.getDate() + 1).getTime()) {
        return "It's due now, so it's on your Home tasks.";
      }
      return `Next feeding around ${next.toLocaleDateString(undefined, { month: 'long', day: 'numeric' })}. We'll remind you on Home.`;
    })(),
    heroDateLabel: `TODAY · ${bucketLabel}`,
    heroPhotoUri: photoUri(todaysPhoto?.uri) ?? undefined,
    photoCountLabel,
    timeline,
    stats: [
      {
        value: cropLbs > 0 ? formatWeightLbs(cropLbs, units).split(' ')[0] : '0',
        label: `${cropLbs > 0 ? formatWeightLbs(cropLbs, units).split(' ')[1] : units === 'metric' ? 'kg' : 'lbs'} picked${cropValue > 0 ? `, about ${formatDollars(cropValue)}` : ''}`,
      },
      { value: `${cropTaskCount}`, label: 'tasks done' },
      ...(SEASON_SHAPE[crop] && !isPerennial(crop) ? [{ value: `${SEASON_SHAPE[crop]!.weeks}`, label: 'week season' }] : []),
    ],
    notes: cropNotes.map((n) => ({ id: n.id, text: n.text, dateISO: n.dateISO })),
  };
}

export default function App() {
  const [screen, setScreen] = useState<Screen>('splash');
  const [profile, setProfile] = useState<GardenProfile | null>(null);

  // Ask for a rating right after a happy moment (see reviewPrompt.ts),
  // with a short pause so the harvest or checkmark lands first.
  // A logged harvest waits for Nice pick's Done (reviewAfterPick), so the
  // prompt follows the celebration instead of covering it.
  const prevProfileRef = useRef<GardenProfile | null>(null);
  const reviewAfterPick = useRef(false);
  function askForReview(delayMs: number) {
    setTimeout(() => {
      StoreReview.hasAction()
        .then((ok) => (ok ? StoreReview.requestReview() : undefined))
        .catch(() => {});
    }, delayMs);
  }
  useEffect(() => {
    const prev = prevProfileRef.current;
    prevProfileRef.current = profile;
    const kind = profile ? reviewMomentKind(prev, profile) : null;
    if (!profile || !kind) return;
    const asked: GardenProfile = { ...profile, reviewAskedAt: new Date().toISOString() };
    prevProfileRef.current = asked;
    setProfile(asked);
    saveProfile(asked).catch(() => {});
    if (kind === 'harvest') reviewAfterPick.current = true;
    else askForReview(1200);
  }, [profile]);
  const [profileLoaded, setProfileLoaded] = useState(false);
  // The splash's own fade-in-and-hold timer, independent of profile/font
  // loading — see SplashScreen.tsx for why. The transition below waits on
  // both, so a slow load holds the brand screen a little longer instead of
  // cutting away mid-animation, and a fast load doesn't skip the beat.
  const [splashDone, setSplashDone] = useState(false);
  // After the splash, its fade-out layer stays on top of the first screen
  // until it has dissolved (see SplashFadeOut).
  const [splashFading, setSplashFading] = useState(true);
  const [selectedCrop, setSelectedCrop] = useState<CropKey | null>(null);
  // Set when the plant check is opened from a plant's page (see
  // PlantDetailScreen's onDiagnose), so it starts on that crop and Back
  // returns there; null means it was opened from Home.
  const [triageCrop, setTriageCrop] = useState<CropKey | null>(null);
  // The recipe page's recipe id (a crop for its star recipe), and where it
  // was opened from so Back returns there.
  const [recipeCrop, setRecipeCrop] = useState<string | null>(null);
  const [recipeFrom, setRecipeFrom] = useState<'home' | 'plant' | 'nicePick' | 'log'>('home');
  // The pick just saved, for the "Nice pick!" screen.
  const [nicePickId, setNicePickId] = useState<string | null>(null);
  function openRecipe(crop: string, from: 'home' | 'plant' | 'nicePick' | 'log') {
    setRecipeCrop(crop);
    setRecipeFrom(from);
    setScreen('recipe');
  }
  // A tapped "almost ready" reminder opens its recipe once the app is past
  // the splash (and onboarding). The launch response is cleared once read,
  // so it doesn't reopen the recipe on every later cold start.
  const [pendingRecipe, setPendingRecipe] = useState<CropKey | null>(null);
  useEffect(() => {
    const handle = (r: Notifications.NotificationResponse | null) => {
      const c = r?.notification.request.content.data?.recipeCrop;
      if (typeof c === 'string' && recipeFor(c)) setPendingRecipe(c as CropKey);
    };
    Notifications.getLastNotificationResponseAsync()
      .then((r) => {
        handle(r);
        if (r) Notifications.clearLastNotificationResponseAsync().catch(() => {});
      })
      .catch(() => {});
    const sub = Notifications.addNotificationResponseReceivedListener((r) => {
      handle(r);
      Notifications.clearLastNotificationResponseAsync().catch(() => {});
    });
    return () => sub.remove();
  }, []);
  // Where Seed starting 101 was opened from, so Back returns there.
  const [seedGuideFrom, setSeedGuideFrom] = useState<'home' | 'calendar' | 'plant' | 'garden'>('home');
  function openSeedGuide(from: 'home' | 'calendar' | 'plant' | 'garden') {
    setSeedGuideFrom(from);
    setScreen('seedGuide');
  }

  // Where Soil 101 was opened from, so Back returns there.
  const [soilGuideFrom, setSoilGuideFrom] = useState<'home' | 'garden'>('home');
  function openSoilGuide(from: 'home' | 'garden') {
    setSoilGuideFrom(from);
    setScreen('soilGuide');
  }

  function toggleIndoorStart(crop: CropKey) {
    setProfile((current) => {
      if (!current) return current;
      const skipped = current.skipIndoorStart ?? [];
      const updated: GardenProfile = {
        ...current,
        skipIndoorStart: skipped.includes(crop) ? skipped.filter((c) => c !== crop) : [...skipped, crop],
      };
      saveProfile(updated).catch(() => {});
      return updated;
    });
  }
  // Set when AddHarvestScreen is opened from a pick's "Edit" link on the
  // Log screen; null means it's logging a new pick.
  const [editingHarvestId, setEditingHarvestId] = useState<string | null>(null);
  // Which tab "+ Add a crop" was opened from, so EditCropsScreen shows the
  // right tab highlighted and `onBack` returns to the right place.
  const [editCropsFrom, setEditCropsFrom] = useState<TabKey>('garden');
  // Same idea for EditLocationScreen — Calendar's season-view lock can open
  // it directly now (see CalendarScreen's "no location set" card), and
  // `onBack` should return there instead of always landing on Settings.
  const [editLocationFrom, setEditLocationFrom] = useState<TabKey>('settings');
  // Which category tab EditCropsScreen should open on — set from My
  // Garden's own active category tab so "+ Add a crop" lands where the
  // user was already browsing, instead of always defaulting to Vegetables.
  const [editCropsInitialCategory, setEditCropsInitialCategory] = useState<CropCategory | 'all'>('all');
  // A boolean overlay rather than a routed screen: routing through `screen`
  // would unmount whatever's underneath (losing onboarding's in-progress
  // wizard state, mid-step) every time it opened.
  const [paywallOpen, setPaywallOpen] = useState(false);
  // Set right after a purchase to show ProWelcomeScreen; isPreview mirrors
  // PaywallScreen's unconfigured-purchases fallback.
  const [proWelcome, setProWelcome] = useState<{ isPreview: boolean } | null>(null);
  // Pro bought from onboarding's paywall, before a garden exists to hold it.
  // Onboarding saves it with the new garden.
  // The welcome card is green edge to edge, so the safe-area strips match it.
  const [welcomeShowing, setWelcomeShowing] = useState(false);
  const [onboardingPro, setOnboardingPro] = useState<{ isPro: boolean; isLifetime: boolean } | null>(null);
  const [recapOpen, setRecapOpen] = useState(false);

  const [fontsLoaded] = useFonts({
    DMSerifDisplay_400Regular,
    DMSans_400Regular,
    DMSans_500Medium,
    DMSans_600SemiBold,
    DMSans_700Bold,
  });

  useEffect(() => {
    (async () => {
      const saved = await loadProfile();
      if (saved) setProfile(saved);
      setProfileLoaded(true);
    })();
  }, []);

  useEffect(() => {
    if (profileLoaded && fontsLoaded && splashDone && screen === 'splash') {
      setScreen(profile ? 'home' : 'onboarding');
    }
  }, [profileLoaded, fontsLoaded, splashDone, screen, profile]);

  // Deep links: io.gardenwise.app://seed-starting (the App Store In-App
  // Event) and universal links from the emails, gardenwise.io/open/?go=soil
  // or ?go=seed-starting. Held until a garden exists and the splash is done,
  // the same way a recipe notification waits. Anything else just opens the app.
  const [pendingGuide, setPendingGuide] = useState<'seed' | 'soil' | null>(null);
  useEffect(() => {
    const handle = (url: string | null) => {
      if (!url) return;
      if (/seed-?starting/i.test(url)) setPendingGuide('seed');
      else if (/[?&]go=soil\b/i.test(url)) setPendingGuide('soil');
    };
    Linking.getInitialURL().then(handle).catch(() => {});
    const sub = Linking.addEventListener('url', (e) => handle(e.url));
    return () => sub.remove();
  }, []);
  useEffect(() => {
    if (pendingGuide && profile && screen !== 'splash' && screen !== 'onboarding') {
      if (pendingGuide === 'seed') openSeedGuide('home');
      else openSoilGuide('home');
      setPendingGuide(null);
    }
    // openSeedGuide and openSoilGuide are plain functions redefined each render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingGuide, profile, screen]);

  useEffect(() => {
    if (pendingRecipe && profile && screen !== 'splash' && screen !== 'onboarding') {
      openRecipe(pendingRecipe, 'home');
      setPendingRecipe(null);
    }
  }, [pendingRecipe, profile, screen]);

  const handleProfileChange = useCallback((p: GardenProfile) => setProfile(p), []);

  // Lives here (not inside HomeScreen) so the estimate arrives regardless of
  // which screen is showing — see useFrostDates.ts.
  useFrostDates(profile, handleProfileChange);

  // Purchases is initialized once, early, regardless of whether a profile
  // exists yet — see purchases.ts for why this is a safe no-op until a
  // real RevenueCat API key is in place there.
  useEffect(() => {
    initPurchases();
  }, []);

  // Once there's a real entitlement to check (profile loaded, Purchases
  // configured), sync profile.isPro to match it — a null result means
  // "not configured yet" or "the check failed," either of which should
  // leave the locally saved value alone rather than silently downgrading
  // someone. The change listener keeps this true going forward too: a
  // renewal, cancellation, or billing issue updates isPro even if it
  // happens while the Paywall isn't open.
  useEffect(() => {
    if (!profile || !isPurchasesConfigured()) return;
    let cancelled = false;
    fetchCurrentEntitlement().then((status) => {
      if (cancelled || status === null) return;
      setProfile((current) => {
        if (!current || (current.isPro === status.isPro && current.isLifetime === status.isLifetime)) return current;
        const updated = { ...current, isPro: status.isPro, isLifetime: status.isLifetime };
        saveProfile(updated).catch(() => {});
        return updated;
      });
    });
    const unsubscribe = onEntitlementChange((status) => {
      setProfile((current) => {
        if (!current || (current.isPro === status.isPro && current.isLifetime === status.isLifetime)) return current;
        const updated = { ...current, isPro: status.isPro, isLifetime: status.isLifetime };
        saveProfile(updated).catch(() => {});
        return updated;
      });
    });
    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, [profile !== null]);

  // Keeps scheduled notifications in sync with the toggle and with the
  // garden itself — a crop added, a task checked off early, a new planted
  // date — regardless of which screen changed it. Keyed on the plan's
  // content rather than the profile object, so unrelated saves (a photo, a
  // weather refresh that changes nothing) don't reschedule everything.
  // Rebuilt each new day too (useToday), so a phone that keeps the app
  // suspended overnight still gets a plan that starts from tomorrow.
  const today = useToday();
  const nudgePlan = useMemo(() => (profile ? planNudges(profile, new Date()) : []), [profile, today]);
  const nudgeKey = profile
    ? `${profile.notificationsEnabled}|${nudgePlan.map((n) => `${n.id}:${n.title}:${n.body}`).join('|')}`
    : null;
  useEffect(() => {
    if (profile) syncNudges(profile.notificationsEnabled, nudgePlan);
  }, [nudgeKey]);

  // Keeps the Worker's copy of the garden (for the weekly email) current,
  // or deletes it once the email is turned off. Same content-keyed idea as
  // the nudges above — weather and savedAt are left out of the key since
  // the server fetches its own weather, so a refresh doesn't trigger an
  // upload. Debounced so a burst of edits is one request.
  const gardenSyncKey = profile
    ? profile.emailRemindersEnabled && profile.email
      ? JSON.stringify({ ...profile, weather: null, weatherFetchedAt: null, savedAt: null, photos: null, emailDigestActive: null })
      : 'off'
    : null;
  useEffect(() => {
    if (!profile || gardenSyncKey === null) return;
    const handle = setTimeout(async () => {
      const result = gardenSyncKey === 'off' ? (await unsyncGarden(), null) : await syncGarden(profile);
      // Mirrors whether the email is really arriving (see types.ts) — a
      // failed request (null while on) leaves the last known value alone.
      if (gardenSyncKey !== 'off' && !result) return;
      const active = !!result && result.confirmed && result.sending;
      setProfile((current) => {
        if (!current || !!current.emailDigestActive === active) return current;
        const updated: GardenProfile = { ...current, emailDigestActive: active };
        saveProfile(updated).catch(() => {});
        return updated;
      });
    }, 2000);
    return () => clearTimeout(handle);
  }, [gardenSyncKey]);

  async function handleAddPhoto(crop: CropKey): Promise<boolean> {
    const uri = await pickPlantPhoto();
    if (!uri) return false;
    setProfile((current) => {
      if (!current) return current;
      const newPhoto: PlantPhoto = { id: `${Date.now()}`, crop, uri, dateISO: new Date().toISOString() };
      const updated: GardenProfile = { ...current, photos: [...(current.photos ?? []), newPhoto] };
      saveProfile(updated).catch(() => {});
      return updated;
    });
    return true;
  }

  // Removes every photo logged for this crop today (there's usually just
  // one, but a same-day retake appends rather than overwrites, so a stray
  // earlier shot from today could otherwise survive on disk unseen).
  function handleDeletePhoto(crop: CropKey) {
    setProfile((current) => {
      if (!current) return current;
      const today = new Date();
      const keep: PlantPhoto[] = [];
      const removed: PlantPhoto[] = [];
      for (const p of current.photos ?? []) {
        if (p.crop === crop && sameDay(new Date(p.dateISO), today)) removed.push(p);
        else keep.push(p);
      }
      removed.forEach((p) => {
        const uri = photoUri(p.uri);
        if (uri) deletePhotoFile(uri);
      });
      const updated: GardenProfile = { ...current, photos: keep };
      saveProfile(updated).catch(() => {});
      return updated;
    });
  }

  function handleAddNote(crop: CropKey, text: string) {
    setProfile((current) => {
      if (!current) return current;
      const newNote: CropNote = { id: `${Date.now()}`, crop, text, dateISO: new Date().toISOString() };
      const updated: GardenProfile = { ...current, notes: [...(current.notes ?? []), newNote] };
      saveProfile(updated).catch(() => {});
      return updated;
    });
  }

  function handleEditNote(id: string, text: string) {
    setProfile((current) => {
      if (!current) return current;
      const updated: GardenProfile = {
        ...current,
        notes: (current.notes ?? []).map((n) => (n.id === id ? { ...n, text } : n)),
      };
      saveProfile(updated).catch(() => {});
      return updated;
    });
  }

  function handleDeleteNote(id: string) {
    setProfile((current) => {
      if (!current) return current;
      const updated: GardenProfile = {
        ...current,
        notes: (current.notes ?? []).filter((n) => n.id !== id),
      };
      saveProfile(updated).catch(() => {});
      return updated;
    });
  }

  function openAddHarvest() {
    setEditingHarvestId(null);
    setScreen('addHarvest');
  }

  function handleDeleteHarvest(id: string) {
    setProfile((current) => {
      if (!current) return current;
      const updated: GardenProfile = {
        ...current,
        harvests: (current.harvests ?? []).filter((h) => h.id !== id),
      };
      saveProfile(updated).catch(() => {});
      return updated;
    });
  }

  function handleRemoveCrop(crop: CropKey) {
    setProfile((current) => {
      if (!current) return current;
      const { [crop]: _removed, ...remainingPlantedWeeks } = current.plantedWeeks;
      const updated: GardenProfile = {
        ...current,
        crops: current.crops.filter((c) => c !== crop),
        plantedWeeks: remainingPlantedWeeks,
      };
      saveProfile(updated).catch(() => {});
      return updated;
    });
  }

  const openPaywall = useCallback(() => setPaywallOpen(true), []);

  const handleTabPress = useCallback((tab: TabKey) => {
    if (tab === 'home') setScreen('home');
    else if (tab === 'garden') setScreen('garden');
    else if (tab === 'settings') setScreen('settings');
    else if (tab === 'log') setScreen('log');
    else if (tab === 'calendar') setScreen('calendar');
  }, []);

  // Rendered outside the SafeAreaView below (not just conditionally inside
  // it) so its background reaches every physical edge of the screen, status
  // bar and home indicator included — matching the native launch screen it
  // hands off from. Nesting it inside the safe-area-inset container instead
  // would leave the app's own paper-colored background showing through in
  // that inset strip, a seam that only shows up on the one screen where
  // it's most obvious.
  if (screen === 'splash') {
    return (
      <>
        <StatusBar barStyle="light-content" />
        <SplashScreen onFinish={() => setSplashDone(true)} />
      </>
    );
  }

  return (
    <>
    <SafeAreaView
      style={[styles.container, screen === 'onboarding' && welcomeShowing && { backgroundColor: colors.pine }]}
    >
      <StatusBar barStyle={screen === 'onboarding' && welcomeShowing ? 'light-content' : 'dark-content'} />

      {screen === 'onboarding' && (
        <OnboardingScreen
          existing={profile}
          onDone={(p) => {
            setProfile(p);
            setOnboardingPro(null);
            setWelcomeShowing(false);
            setScreen('home');
          }}
          // Only offer a way out if there's already a saved garden to go back to.
          onCancel={profile ? () => setScreen('home') : undefined}
          onOpenPaywall={openPaywall}
          proUnlocked={onboardingPro}
          onWelcomeChange={setWelcomeShowing}
        />
      )}

      {screen === 'home' && profile && (
        <HomeScreen
          profile={profile}
          onProfileChange={handleProfileChange}
          onOpenTriage={() => {
            setTriageCrop(null);
            setScreen('triage');
          }}
          onOpenSeedGuide={() => openSeedGuide('home')}
          onOpenSoilGuide={() => openSoilGuide('home')}
          onOpenMyGarden={() => setScreen('garden')}
          onOpenLog={() => setScreen('log')}
          onOpenAddHarvest={openAddHarvest}
          onAddPhotoFor={(crop) => {
            setSelectedCrop(crop);
            setScreen('plant');
          }}
          onTakePhotoFor={async (crop) => {
            // Camera first (TestFlight note 2026-11-20), then the crop's
            // page with the new photo on it. Cancelled: stay on Home.
            const saved = await handleAddPhoto(crop);
            if (!saved) return;
            setSelectedCrop(crop);
            setScreen('plant');
          }}
          onOpenRecipe={(crop) => openRecipe(crop, 'home')}
          onOpenPaywall={openPaywall}
          activeTab="home"
          onTabPress={handleTabPress}
        />
      )}

      {screen === 'seedGuide' && (
        <SeedStartingGuideScreen
          backLabel={
            seedGuideFrom === 'plant' && selectedCrop
              ? `Back to ${cropLabel(selectedCrop)}`
              : seedGuideFrom === 'calendar'
                ? 'Back to calendar'
                : seedGuideFrom === 'garden'
                  ? 'Back to my garden'
                  : 'Back to today'
          }
          onBack={() => setScreen(seedGuideFrom)}
        />
      )}

      {screen === 'soilGuide' && (
        <SoilGuideScreen
          backLabel={soilGuideFrom === 'garden' ? 'Back to my garden' : 'Back to today'}
          onBack={() => setScreen(soilGuideFrom === 'garden' ? 'garden' : 'home')}
        />
      )}

      {screen === 'triage' && profile && (
        <TriageScreen
          key={triageCrop ?? 'home'}
          profile={profile}
          initialCrop={triageCrop ?? undefined}
          backLabel={triageCrop ? `Back to ${cropLabel(triageCrop)}` : undefined}
          onDone={() => setScreen(triageCrop ? 'plant' : 'home')}
        />
      )}

      {screen === 'garden' && profile && (
        <MyGardenScreen
          profile={profile}
          onProfileChange={handleProfileChange}
          onOpenCrop={(crop) => {
            setSelectedCrop(crop);
            setScreen('plant');
          }}
          onAddCrop={(category) => {
            setEditCropsFrom('garden');
            setEditCropsInitialCategory(category);
            setScreen('editCrops');
          }}
          onRemoveCrop={handleRemoveCrop}
          onOpenLog={() => setScreen('log')}
          onOpenSeedGuide={() => openSeedGuide('garden')}
          onOpenSoilGuide={() => openSoilGuide('garden')}
          activeTab="garden"
          onTabPress={handleTabPress}
        />
      )}

      {screen === 'editCrops' && profile && (
        <EditCropsScreen
          profile={profile}
          onProfileChange={handleProfileChange}
          onBack={() => setScreen(editCropsFrom === 'settings' ? 'settings' : 'garden')}
          onOpenPaywall={openPaywall}
          activeTab={editCropsFrom}
          onTabPress={handleTabPress}
          initialCategory={editCropsInitialCategory}
        />
      )}

      {screen === 'editLocation' && profile && (
        <EditLocationScreen
          profile={profile}
          onProfileChange={handleProfileChange}
          onBack={() => setScreen(editLocationFrom)}
          activeTab={editLocationFrom}
          onTabPress={handleTabPress}
        />
      )}

      {screen === 'plant' && profile && selectedCrop && (
        <PlantDetailScreen
          {...plantDetailProps(profile, selectedCrop)}
          onBack={() => setScreen('garden')}
          // Photos track a crop that's growing: none until it's marked planted.
          onAddPhoto={effectiveBucket(profile, selectedCrop) !== 'w0' ? () => handleAddPhoto(selectedCrop) : undefined}
          onRetakePhoto={() => handleAddPhoto(selectedCrop)}
          onDeletePhoto={() => handleDeletePhoto(selectedCrop)}
          onAddNote={(text) => handleAddNote(selectedCrop, text)}
          onEditNote={handleEditNote}
          onDeleteNote={handleDeleteNote}
          onDiagnose={() => {
            setTriageCrop(selectedCrop);
            setScreen('triage');
          }}
          onToggleIndoorStart={() => toggleIndoorStart(selectedCrop)}
          onOpenSeedGuide={() => openSeedGuide('plant')}
          onRemove={() => {
            handleRemoveCrop(selectedCrop);
            setScreen('garden');
          }}
          recipes={recipesFor(selectedCrop)}
          onOpenRecipe={(id) => openRecipe(id, 'plant')}
          activeTab="garden"
          onTabPress={handleTabPress}
        />
      )}

      {screen === 'recipe' && recipeCrop && recipeById(recipeCrop) && (
        <RecipeScreen
          recipe={recipeById(recipeCrop)!}
          backLabel={
            recipeFrom === 'plant' && selectedCrop
              ? `Back to ${cropLabel(selectedCrop)}`
              : recipeFrom === 'nicePick'
                ? 'Back'
                : recipeFrom === 'log'
                  ? 'Back to harvest'
                  : 'Back to today'
          }
          onBack={() =>
            setScreen(
              recipeFrom === 'plant' && selectedCrop
                ? 'plant'
                : recipeFrom === 'nicePick' && nicePickId
                  ? 'nicePick'
                  : recipeFrom === 'log'
                    ? 'log'
                    : 'home'
            )
          }
          activeTab={recipeFrom === 'plant' ? 'garden' : recipeFrom === 'nicePick' || recipeFrom === 'log' ? 'log' : 'home'}
          onTabPress={handleTabPress}
        />
      )}

      {screen === 'settings' && profile && (
        <SettingsScreen
          profile={profile}
          onProfileChange={handleProfileChange}
          onEditGarden={() => {
            setEditLocationFrom('settings');
            setScreen('editLocation');
          }}
          onEditCrops={() => {
            setEditCropsFrom('settings');
            setEditCropsInitialCategory('all');
            setScreen('editCrops');
          }}
          onDeleteAccount={() => setScreen('deleteAccount')}
          onOpenPaywall={openPaywall}
          activeTab="settings"
          onTabPress={handleTabPress}
        />
      )}

      {screen === 'deleteAccount' && profile && (
        <DeleteAccountScreen
          profile={profile}
          onBack={() => setScreen('settings')}
          onConfirmDelete={async () => {
            await unsyncGarden();
            await clearProfile();
            setProfile(null);
            setScreen('onboarding');
          }}
        />
      )}

      {screen === 'log' && profile && (
        <LogScreen
          profile={profile}
          onAddHarvest={openAddHarvest}
          onOpenPaywall={openPaywall}
          onOpenRecap={() => setRecapOpen(true)}
          onAddNote={handleAddNote}
          onEditNote={handleEditNote}
          onDeleteNote={handleDeleteNote}
          onEditHarvest={(id) => {
            setEditingHarvestId(id);
            setScreen('addHarvest');
          }}
          onDeleteHarvest={handleDeleteHarvest}
          onOpenRecipe={(c) => openRecipe(c, 'log')}
          activeTab="log"
          onTabPress={handleTabPress}
        />
      )}

      {screen === 'addHarvest' && profile && (
        <AddHarvestScreen
          key={editingHarvestId ?? 'new'}
          profile={profile}
          existing={(profile.harvests ?? []).find((h) => h.id === editingHarvestId)}
          onCancel={() => setScreen('log')}
          onSave={(entry) => {
            const harvests = profile.harvests ?? [];
            const updated: GardenProfile = {
              ...profile,
              harvests: harvests.some((h) => h.id === entry.id)
                ? harvests.map((h) => (h.id === entry.id ? entry : h))
                : [...harvests, entry],
            };
            const isNew = !harvests.some((h) => h.id === entry.id);
            setProfile(updated);
            saveProfile(updated).catch(() => {});
            // A new pick gets the "Nice pick!" moment; an edit goes straight back.
            if (isNew) {
              setNicePickId(entry.id);
              setScreen('nicePick');
            } else {
              setScreen('log');
            }
          }}
        />
      )}

      {screen === 'nicePick' && profile && nicePickId && (profile.harvests ?? []).some((h) => h.id === nicePickId) && (
        <NicePickScreen
          profile={profile}
          entry={(profile.harvests ?? []).find((h) => h.id === nicePickId)!}
          onDone={() => {
            setScreen('log');
            if (reviewAfterPick.current) {
              reviewAfterPick.current = false;
              askForReview(600);
            }
          }}
          onLogAnother={openAddHarvest}
          onOpenRecipe={() => {
            const pick = (profile.harvests ?? []).find((h) => h.id === nicePickId);
            if (pick) openRecipe(pick.crop, 'nicePick');
          }}
        />
      )}

      {screen === 'calendar' && profile && (
        <CalendarScreen
          profile={profile}
          onOpenPaywall={openPaywall}
          onOpenLocation={() => {
            setEditLocationFrom('calendar');
            setScreen('editLocation');
          }}
          onOpenSeedGuide={() => openSeedGuide('calendar')}
          activeTab="calendar"
          onTabPress={handleTabPress}
        />
      )}

      {paywallOpen && profile && screen !== 'onboarding' && (
        <SafeAreaView style={[StyleSheet.absoluteFill, { backgroundColor: colors.pine }]}>
          <PaywallScreen
            profile={profile}
            onProfileChange={handleProfileChange}
            onClose={() => setPaywallOpen(false)}
            onPurchased={(isPreview) => {
              setPaywallOpen(false);
              // Nothing to ask someone who's already getting the weekly email.
              if (!(profile.email && profile.emailRemindersEnabled)) setProWelcome({ isPreview });
            }}
          />
        </SafeAreaView>
      )}

      {/* From onboarding there may be no saved garden yet: the paywall only
          reads isPro/isLifetime, and the result goes back to onboarding,
          which saves it with the garden (onboarding asks for email itself,
          so no Pro welcome screen here). */}
      {paywallOpen && screen === 'onboarding' && (
        <SafeAreaView style={[StyleSheet.absoluteFill, { backgroundColor: colors.pine }]}>
          <PaywallScreen
            profile={
              ({
                ...(profile ?? {}),
                isPro: !!(profile?.isPro || onboardingPro?.isPro),
                isLifetime: onboardingPro?.isPro ? onboardingPro.isLifetime : profile?.isLifetime,
              }) as GardenProfile
            }
            persist={false}
            onProfileChange={(p) => setOnboardingPro({ isPro: !!p.isPro, isLifetime: !!p.isLifetime })}
            onClose={() => setPaywallOpen(false)}
            onPurchased={() => setPaywallOpen(false)}
          />
        </SafeAreaView>
      )}

      {proWelcome && profile && (
        <SafeAreaView style={[StyleSheet.absoluteFill, { backgroundColor: colors.pine }]}>
          <ProWelcomeScreen
            profile={profile}
            isPreview={proWelcome.isPreview}
            onProfileChange={handleProfileChange}
            onDone={() => setProWelcome(null)}
          />
        </SafeAreaView>
      )}

      {recapOpen && profile && (
        <SafeAreaView style={StyleSheet.absoluteFill}>
          <SeasonRecapScreen profile={profile} onClose={() => setRecapOpen(false)} />
        </SafeAreaView>
      )}
    </SafeAreaView>
    {splashFading && <SplashFadeOut onGone={() => setSplashFading(false)} />}
    </>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.paper },
});
