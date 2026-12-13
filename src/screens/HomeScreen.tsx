// HomeScreen.tsx
// Screens 4a (active day) and 4b (quiet day) from the design handoff —
// replaces the old watering-schedule dashboard entirely, per the README:
// "a task list personalized by crop is a commodity." Task completion,
// and today's task list are all real (see taskEngine.ts).
//
// 5e (offline) is real too: this app is already local-storage-first, so
// task completion, harvest logging, and photo capture all keep working
// with zero connectivity — nothing here was ever blocking on network. The
// only thing that actually depends on a connection is the weather fetch,
// so that's the only thing the offline banner talks about, using the real
// last-fetched timestamp rather than the mockup's generic "syncs when
// you're back" (there's no sync destination to promise here — see
// storage.ts).
//
// 5d (cold-start) is real too, now that frost.ts exists: it triggers when
// today is before the user's real, historically-estimated last frost date
// for their actual coordinates (not a calendar-month guess, which would be
// wrong for the Southern Hemisphere and any non-temperate climate). The
// mockup's "one nudge a month until spring" promise is dropped — there's no
// scheduled-notification system built for that, and promising proactive
// pings the app doesn't send would be worse than not mentioning it.

import React, { useMemo, useState } from 'react';
import { Image, Linking, Modal, RefreshControl, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import * as Notifications from 'expo-notifications';
import { CropKey, computeSchedule } from '../engines/scheduleEngine';
import { PlantedBucket } from '../engines/alertsEngine';
import {
  DailyTask,
  WateringNote,
  effectiveBucket,
  getTodayTasks,
  isSeedStartTask,
  nextSeedStep,
  activeSeedStartPlan,
  dateKey,
  isTaskComplete,
  isWateringTask,
  seedSeasonCard,
  soilSeasonCard,
  toggleTask,
  wateringNotes,
  plantedBedCrops,
  rainSkipText,
  isRestingPerennial,
  soilCheckTitle,
} from '../engines/taskEngine';
import { useLiveWeather } from '../hooks/useLiveWeather';
import { useNetworkStatus } from '../hooks/useNetworkStatus';
import { formatTemp, UnitSystem } from '../utils/units';
import { saveProfile } from '../api/storage';
import { GardenProfile } from '../types';
import { colors, fonts, radius, page, sectionHeading } from '../theme';
import { bedCrops, cropInSentence, cropLabel } from '../cropMeta';
import { NEXT_ACTION, STAGE_HEADLINE } from '../plantStageContent';
import { plantingGuidanceFor } from '../engines/plantingGuide';
import { CropIcon, IconCircle, PillButton, TabBar, TabKey } from '../components/ui';
import { IconName, LineIcon } from '../components/icons';
import { cropPhoto } from '../cropPhotos';
import { dailyRecipe, isReadyToPick } from '../engines/recipeEngine';
import { recipePhoto } from '../content/recipePhotos';
import { recipeId } from '../content/recipes';
import { OwlMark } from '../components/OwlMark';
import { TrialCard } from '../components/TrialCard';
import { useToday } from '../hooks/useToday';
import { isOutOfSeason, isSeasonOver, seasonNote } from '../engines/seasonFit';

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

const BUCKET_RANK: Record<PlantedBucket, number> = { w0: 0, w2: 1, w4: 2, w8: 3 };

// Not date-scoped like daily tasks — one-time prep, so a check-off sticks
// for the whole cold season rather than resetting every day.
const COLD_START_TASKS: DailyTask[] = [
  {
    id: 'coldstart-order-seeds',
    icon: '🌱',
    iconBg: colors.selectedBg,
    title: 'Order or check your seeds',
    detail: 'Confirm what you already have before buying more',
    category: 'tend',
  },
  {
    id: 'coldstart-prep-bed',
    icon: '🧤',
    iconBg: colors.selectedBg,
    title: 'Clean and prep your bed',
    soilGuide: true,
    detail: "Clear old growth and refresh the soil while it's easy to reach",
    category: 'tend',
  },
  {
    id: 'coldstart-plan-layout',
    icon: '📐',
    iconBg: colors.selectedBg,
    title: 'Plan out your bed layout',
    detail: "Decide what goes where before you're rushing to plant",
    category: 'tend',
  },
];

// Added to the cold-season "Get ready" list only when at least one crop is
// being started from seed, so a buy-seedlings garden never sees it.
const SEED_SUPPLIES_TASK: DailyTask = {
  id: 'coldstart-seed-supplies',
  icon: '🪴',
  iconBg: colors.selectedBg,
  title: 'Gather seed-starting supplies',
  detail: 'A tray with a lid, seed-starting mix, a heat mat, and a grow light',
  category: 'tend',
  guide: true,
};

function todayMonthDay(d: Date): string {
  return `${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function formatMonthDay(monthDay: string): string {
  const [m, d] = monthDay.split('-').map(Number);
  return new Date(2021, m - 1, d).toLocaleDateString(undefined, { month: 'long', day: 'numeric' });
}

export default function HomeScreen({
  profile,
  onProfileChange,
  onOpenTriage,
  onOpenSeedGuide,
  onOpenSoilGuide,
  onOpenMyGarden,
  onOpenLog,
  onOpenAddHarvest,
  onAddPhotoFor,
  onTakePhotoFor,
  onOpenRecipe,
  onOpenPaywall,
  activeTab = 'home',
  onTabPress,
}: {
  profile: GardenProfile;
  onProfileChange: (p: GardenProfile) => void;
  onOpenTriage: () => void;
  /** 'steps' opens the guide at its five steps; default is the supply list. */
  onOpenSeedGuide: (startAt?: 'kit' | 'steps') => void;
  /** Soil 101, from the "Get your soil ready" card. */
  onOpenSoilGuide: () => void;
  onOpenMyGarden: () => void;
  onOpenLog: () => void;
  onOpenAddHarvest: () => void;
  onAddPhotoFor: (crop: CropKey) => void;
  /** Opens the camera/photo picker for a crop right away, saves the photo,
   * then shows the crop's page. */
  onTakePhotoFor?: (crop: CropKey) => void;
  /** Opens a crop's star recipe (the "Cook from your garden" card). */
  /** Takes a recipe id (a crop for its star recipe). */
  onOpenRecipe?: (id: string) => void;
  /** The one-time "Try Pro free" card's button. */
  onOpenPaywall?: () => void;
  activeTab?: TabKey;
  onTabPress?: (tab: TabKey) => void;
}) {
  const { refreshing, error, refresh } = useLiveWeather(profile, onProfileChange);
  const { isOnline } = useNetworkStatus();
  const [photoPickerOpen, setPhotoPickerOpen] = useState(false);

  const today = useToday();
  // Something checked off on an earlier day drops off Home. Most tasks get
  // a fresh id each day, but seed-starting steps and the "Get ready" prep
  // list keep theirs for weeks, so they used to sit on Home crossed out
  // ("Done 10:00 AM", no date) long after the day they were done.
  const doneBeforeToday = (id: string) => {
    const at = isTaskComplete(profile, id);
    return !!at && dateKey(new Date(at)) !== dateKey(today);
  };
  // Checking off a planting task plants the crop, which stops that task
  // from being generated. Keep it on screen, checked, for the rest of the
  // day so it doesn't just vanish when tapped.
  const [keptDone, setKeptDone] = useState<DailyTask[]>([]);
  const tasks = useMemo(() => {
    const list = getTodayTasks(profile, today).filter((t) => !doneBeforeToday(t.id));
    const kept = keptDone.filter(
      (k) => !list.some((t) => t.id === k.id) && !!isTaskComplete(profile, k.id) && !doneBeforeToday(k.id)
    );
    return [...list, ...kept];
  }, [profile, today, keptDone]);

  function handleToggle(taskId: string) {
    const task = tasks.find((t) => t.id === taskId);
    if (task && !isTaskComplete(profile, taskId)) setKeptDone((k) => [...k.filter((t) => t.id !== taskId), task]);
    const updated = toggleTask(profile, taskId);
    onProfileChange(updated);
    saveProfile(updated).catch(() => {});
  }

  const dateLabel = today.toLocaleDateString(undefined, {
    weekday: 'long',
    month: 'short',
    day: 'numeric',
  });

  const lastFrostMD = profile.frostDates?.lastFrostMonthDay ?? null;
  const isColdStart = !!lastFrostMD && todayMonthDay(today) < lastFrostMD;
  const daysToFrost = useMemo(() => {
    if (!lastFrostMD) return null;
    const [m, d] = lastFrostMD.split('-').map(Number);
    const target = new Date(today.getFullYear(), m - 1, d);
    const startOfToday = new Date(today.getFullYear(), today.getMonth(), today.getDate());
    return Math.round((target.getTime() - startOfToday.getTime()) / 86400000);
  }, [lastFrostMD, today]);

  // Seed starting happens in exactly the cold weeks Home otherwise calls
  // "not planting season yet", so its steps get their own section there.
  const seedTasks = tasks.filter((t) => isSeedStartTask(t.id));
  // Care for what's already in the ground — winter greens, overwintering
  // garlic, perennials — keeps going through the cold months too, so it
  // gets its own section rather than being hidden behind the frost
  // countdown.
  // Watering is scheduled from the garden's crop list whether or not
  // anything's planted yet; in the cold months that would mean watering an
  // empty bed, so it only shows once something is actually in the ground.
  const anythingInBed = bedCrops(profile.crops).some(
    (c) => effectiveBucket(profile, c, today) !== 'w0' && !isSeasonOver(profile, c, today)
  );
  // Everything planted in the bed has been finished by frost: no bed watering until something new goes in.
  const plantedInBed = bedCrops(profile.crops).filter((c) => effectiveBucket(profile, c, today) !== 'w0');
  const bedFinished = plantedInBed.length > 0 && plantedInBed.every((c) => isSeasonOver(profile, c, today));
  // Watering is one card, not several tasks: the bed's schedule and any
  // tree soil checks due today, plus each crop's watering advice as a
  // short note. It counts as one item, done once everything in it is.
  const waterTasks = tasks.filter(
    (t) => isWateringTask(t.id) && ((!isColdStart && !bedFinished) || anythingInBed || !t.id.startsWith('water-'))
  );
  const waterNotes = useMemo(() => wateringNotes(profile, today), [profile, today]);
  const waterDone = waterTasks.length > 0 && waterTasks.every((t) => isTaskComplete(profile, t.id));
  // Rain covered today's watering: the card says so instead of vanishing,
  // so it doesn't look like the app forgot.
  const rainNote = useMemo(() => (anythingInBed ? rainSkipText(profile, today) : null), [profile, today, anythingInBed]);
  const jobTasks = tasks.filter((t) => !isWateringTask(t.id));
  const careTasks = jobTasks.filter((t) => !isSeedStartTask(t.id));
  const waterItems = waterTasks.length > 0 ? 1 : 0;
  const doneCount = jobTasks.filter((t) => isTaskComplete(profile, t.id)).length + (waterDone ? 1 : 0);
  const totalCount = jobTasks.length + waterItems;
  const leftCount = totalCount - doneCount;

  function toggleWatering() {
    let updated = profile;
    for (const t of waterTasks) {
      const done = !!isTaskComplete(updated, t.id);
      if (waterDone ? done : !done) updated = toggleTask(updated, t.id);
    }
    onProfileChange(updated);
    saveProfile(updated).catch(() => {});
  }

  const nextSeed = useMemo(() => nextSeedStep(profile, today), [profile, today]);
  // "Seed season is coming": from three weeks before the first sowing.
  // "Try Pro free": once, after setup, until closed or they go Pro. Seed and
  // soil cards wait behind it so Home never stacks two cards.
  const showTrial = !!onOpenPaywall && !profile.isPro && !profile.trialCardDismissed;
  function dismissTrial() {
    const updated = { ...profile, trialCardDismissed: true };
    onProfileChange(updated);
    saveProfile(updated).catch(() => {});
  }
  const seedSeason = useMemo(() => (showTrial ? null : seedSeasonCard(profile, today)), [profile, today, showTrial]);
  function dismissSeedSeason() {
    if (!seedSeason) return;
    const updated = { ...profile, seedSeasonCardDismissed: dateKey(seedSeason.date) };
    onProfileChange(updated);
    saveProfile(updated).catch(() => {});
  }
  const seedSeasonDays = seedSeason
    ? Math.round((seedSeason.date.getTime() - new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime()) / 86400000)
    : 0;
  const seedSeasonCardEl = seedSeason ? (
    <View style={styles.seedCard}>
      <TouchableOpacity onPress={dismissSeedSeason} style={styles.seedClose} accessibilityRole="button" accessibilityLabel="Hide this card">
        <LineIcon name="close" size={18} color={colors.inkSoft} />
      </TouchableOpacity>
      <View style={styles.seedHead}>
        <OwlMark size={84} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={styles.seedEyebrow}>Seed season is coming</Text>
          <Text style={styles.seedTitle}>
            {seedSeasonDays === 0
              ? 'Your first seeds go in today'
              : `Your first seeds go in ${seedSeasonDays === 1 ? 'tomorrow' : `on ${seedSeason.date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}`}`}
          </Text>
        </View>
      </View>
      <Text style={styles.seedBody}>
        Starting seeds is easier than it looks. Here's what you need and how to do it, step by step.
      </Text>
      <View style={styles.seedButtons}>
        {/* One button: the guide holds both the kit and the five steps. */}
        <PillButton label="See the 5 steps" small onPress={() => onOpenSeedGuide('steps')} style={{ flex: 1 }} />
      </View>
    </View>
  ) : null;
  // "Get your soil ready" before spring planting (Soil 101). Waits its
  // turn behind the seed-season card so Home never stacks two guides.
  const soilSeason = useMemo(() => (seedSeason ? null : soilSeasonCard(profile, today)), [profile, today, seedSeason]);
  function dismissSoilSeason() {
    if (!soilSeason) return;
    const updated = { ...profile, soilCardDismissed: dateKey(soilSeason.lastFrost) };
    onProfileChange(updated);
    saveProfile(updated).catch(() => {});
  }
  const soilCardEl = soilSeason ? (
    <View style={styles.seedCard}>
      <TouchableOpacity onPress={dismissSoilSeason} style={styles.seedClose} accessibilityRole="button" accessibilityLabel="Hide this card">
        <LineIcon name="close" size={18} color={colors.inkSoft} />
      </TouchableOpacity>
      <View style={styles.seedHead}>
        <IconCircle name="shovel" size={64} bg={colors.pine} color={colors.onPine} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={styles.seedEyebrow}>Spring planting is coming</Text>
          <Text style={styles.seedTitle}>Get your soil ready</Text>
        </View>
      </View>
      <Text style={styles.seedBody}>
        Good soil is what makes a garden thrive. A little work now means more food all season.
      </Text>
      <View style={styles.seedButtons}>
        <PillButton label="See the 6 steps" small onPress={onOpenSoilGuide} style={{ flex: 1 }} />
      </View>
    </View>
  ) : null;
  const startingFromSeed = profile.crops.some((c) => c !== 'other' && activeSeedStartPlan(profile, c as CropKey, today));
  const coldStartTasks = (startingFromSeed ? [SEED_SUPPLIES_TASK, ...COLD_START_TASKS] : COLD_START_TASKS).filter(
    (t) => !doneBeforeToday(t.id)
  );

  // "Getting ready to grow" only when there's genuinely nothing to do.
  const coldShown = [...careTasks, ...seedTasks];
  const coldLeft = coldShown.filter((t) => !isTaskComplete(profile, t.id)).length + (waterItems && !waterDone ? 1 : 0);
  // "Cook from your garden": today's star recipe (same all day, new each day).
  const todaysRecipe = useMemo(() => dailyRecipe(profile, today), [profile, today]);
  const todaysRecipePhoto = todaysRecipe ? recipePhoto(recipeId(todaysRecipe)) : null;

  const units: UnitSystem = profile.units ?? 'imperial';

  // For the quiet-day card and "ready to pick" list — the crop furthest
  // along its (coarse) planted bucket. Home is strictly today's to-do
  // list, so a not-planted-yet crop only qualifies once its planting date
  // is actually today or already past due — never a preview of something
  // due later this week or beyond (see plantingGuidanceFor's isPastDue in
  // engines/plantingGuide.ts), otherwise a crop that isn't plantable for
  // months would get featured as if it were today's business.
  const gardenCrops = profile.crops.filter((c): c is CropKey => c !== 'other');
  const featurableCrops = gardenCrops.filter((c) => {
    const bucket = effectiveBucket(profile, c, today);
    // A resting perennial has nothing to go and check on.
    if (bucket !== 'w0') return !isRestingPerennial(profile, c, today) || !!seasonNote(profile, c, today);
    return plantingGuidanceFor(c, profile.frostDates).isPastDue;
  });
  const sortedByStage = [...featurableCrops].sort((a, b) => {
    const ba = effectiveBucket(profile, a, today);
    const bb = effectiveBucket(profile, b, today);
    return BUCKET_RANK[bb] - BUCKET_RANK[ba];
  });
  const topCrop = sortedByStage[0];
  const topBucket = topCrop ? effectiveBucket(profile, topCrop, today) : null;

  // "Add a photo" used to always jump straight to topCrop with no way to
  // pick a different one — fine with one crop, but with several there was
  // no way to photograph anything but whichever one Home happened to
  // feature. Skip the picker when there's nothing to choose between.
  // Only planted crops can be photographed. "Plant it" (the featured crop
  // isn't planted yet) opens that crop's page instead of the photo picker.
  const photoCrops = gardenCrops.filter((c) => effectiveBucket(profile, c, today) !== 'w0');
  // Always a photo (TestFlight note 2026-11-20): it used to turn into
  // "Plant it" and open the crop page whenever Home's featured crop wasn't
  // planted yet. Planting has its own card above.
  // Always ask which crop, even with one planted (TestFlight note
  // 2026-11-21: going straight to the camera felt like a random pick).
  const unplantedCount = gardenCrops.length - photoCrops.length;
  function openAddPhoto() {
    if (photoCrops.length > 0) {
      setPhotoPickerOpen(true);
    } else {
      onOpenMyGarden();
    }
  }
  const topNotPlanted = topBucket === 'w0';
  const checkOnId = topCrop
    ? `checkon-${topCrop}-${today.getFullYear()}-${today.getMonth() + 1}-${today.getDate()}`
    : '';
  const checkOnDone = !!checkOnId && !!isTaskComplete(profile, checkOnId);
  const topGuidance =
    topCrop && topNotPlanted ? plantingGuidanceFor(topCrop, profile.frostDates) : null;
  const readyToPick = gardenCrops.filter((c) => isReadyToPick(profile, c, today));

  const nextReminder = [...profile.scheduledReminders]
    .filter((r) => new Date(r.dateISO).getTime() > today.getTime())
    .sort((a, b) => new Date(a.dateISO).getTime() - new Date(b.dateISO).getTime())[0];

  const weatherAlert = useMemo(
    () =>
      computeSchedule({
        crops: plantedBedCrops(profile),
        sun: profile.sun,
        bedWidthFt: profile.bedWidthFt,
        bedLengthFt: profile.bedLengthFt,
        method: profile.method,
        lineSpacingIn: profile.lineSpacingIn,
        emitterSpacingIn: profile.emitterSpacingIn,
        emitterGph: profile.emitterGph,
        weather: profile.weather,
      }).weatherAlert,
    [profile]
  );

  // With no scheduled tasks, Home can still offer one thing to do (plant or
  // check on the featured crop) or something to pick. The headline counts
  // it, so it never says "Nothing to do" over a to-do.
  const quietTitle = topCrop
    ? checkOnDone
      ? 'All done for today'
      : 'One thing today'
    : readyToPick.length > 0
      ? 'Ready to pick'
      : 'Nothing to do today';
  const nothingLeft = quietTitle === 'Nothing to do today' || quietTitle === 'All done for today';

  // The green header's headline: how much today holds, in words.
  const heroTitle = isColdStart
    ? coldLeft > 0
      ? `${countWords(coldLeft)} ${coldLeft === 1 ? 'thing' : 'things'} today`
      : coldShown.length + waterItems > 0
        ? 'All done for today'
        : 'Getting ready to grow'
    : totalCount === 0
      ? quietTitle
      : leftCount === 0
        ? 'All done for today'
        : doneCount === 0
          ? `${countWords(totalCount)} ${totalCount === 1 ? 'thing' : 'things'} today`
          : `${countWords(leftCount)} more to go`;
  // Watering shows as a quiet line in the header when the rain has it
  // covered, and as a task in the list when there's watering to do.
  const rainOnly = !!rainNote && waterTasks.length === 0;
  const waterRow =
    waterTasks.length > 0 ? (
      <WateringRow waterTasks={waterTasks} notes={waterNotes} done={waterDone} onToggle={toggleWatering} />
    ) : null;
  const taskCards = (list: DailyTask[]) =>
    list.map((t) => (
      <TaskRow
        key={t.id}
        task={t}
        completedAt={isTaskComplete(profile, t.id)}
        onToggle={() => handleToggle(t.id)}
        onOpenGuide={() => onOpenSeedGuide()}
        onOpenSoilGuide={onOpenSoilGuide}
      />
    ));

  return (
    <View style={styles.screen}>
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.content}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={() => refresh(true)} tintColor={colors.mossGreen} />
        }
      >
        <View style={styles.hero}>
          <View style={styles.heroTop}>
            <Text style={styles.heroDate}>{dateLabel}</Text>
            {profile.weather ? (
              <View style={styles.heroWeather}>
                <LineIcon name={weatherIcon(profile.weather.weatherCode)} size={18} color={colors.pineFoot} />
                {profile.weather.tempF != null ? (
                  <Text style={styles.heroWeatherText}>{formatTemp(profile.weather.tempF, units)}</Text>
                ) : null}
                {profile.weather.todayHighF != null && profile.weather.todayLowF != null ? (
                  <Text style={styles.heroWeatherHL}>
                    H:{formatTemp(profile.weather.todayHighF, units)} L:{formatTemp(profile.weather.todayLowF, units)}
                  </Text>
                ) : null}
              </View>
            ) : null}
          </View>
          <Text style={styles.heroTitle}>{heroTitle}</Text>
          {totalCount === 0 && !isColdStart && nothingLeft ? <Text style={styles.heroNote}>Enjoy the garden.</Text> : null}
          {isColdStart && daysToFrost != null ? (
            <View style={styles.heroChip}>
              <LineIcon name="snowflake" size={15} color={colors.ink} />
              <Text style={styles.heroChipText}>
                {daysToFrost} {daysToFrost === 1 ? 'day' : 'days'} to your last frost, {formatMonthDay(lastFrostMD!)}
              </Text>
            </View>
          ) : null}
          {rainOnly ? (
            <>
              <View style={styles.heroChip}>
                <LineIcon name="rain" size={15} color={colors.ink} />
                <Text style={styles.heroChipText}>No watering today</Text>
              </View>
              <Text style={styles.heroNote}>{rainNote}</Text>
            </>
          ) : null}
        </View>

        {!isOnline ? (
          <View style={styles.noticeCard}>
            <LineIcon name="offline" size={20} color={colors.inkSoft} />
            <Text style={styles.noticeText}>
              You're offline, {weatherAgeLabel(profile.weatherFetchedAt)}. Tasks and photos still save normally.
            </Text>
          </View>
        ) : null}

        {error && isOnline ? <Text style={styles.errorText}>{error}</Text> : null}

        {showTrial ? <TrialCard onStart={onOpenPaywall!} onClose={dismissTrial} /> : null}
        {seedSeasonCardEl}
        {soilCardEl}

        {isColdStart && daysToFrost != null ? (
          <>
            {waterRow}

            {careTasks.length > 0 ? (
              <>
                <Text style={styles.sectionLabel}>In your garden</Text>
                {taskCards(careTasks)}
              </>
            ) : null}

            {seedTasks.length > 0 ? (
              <>
                <Text style={styles.sectionLabel}>Seed starting</Text>
                {taskCards(seedTasks)}
              </>
            ) : null}

            {nextSeed ? (
              <TouchableOpacity style={styles.nextUpCard} onPress={() => onOpenSeedGuide()} accessibilityRole="button">
                <View style={styles.nextUpHead}>
                  <Text style={styles.nextUpLabel}>Next up</Text>
                  <Text style={styles.nextUpDate}>
                    {nextSeed.date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}
                  </Text>
                </View>
                <Text style={styles.nextUpTitle}>{nextSeed.task.title}</Text>
                <Text style={styles.nextUpBody}>{nextSeed.task.detail}</Text>
              </TouchableOpacity>
            ) : null}

            {coldStartTasks.length > 0 ? (
              <>
                <Text style={styles.sectionLabel}>Get ready</Text>
                {taskCards(coldStartTasks)}
              </>
            ) : null}

            <Text style={styles.frostFootnote}>
              Your last frost date is estimated from your area's weather history over the past few years. Check back
              as the date gets closer.
            </Text>
          </>
        ) : totalCount > 0 ? (
          <>
            {waterRow}
            {taskCards(jobTasks)}

            {weatherAlert ? (
              <View style={styles.noticeCard}>
                <LineIcon name="thermometer" size={20} color={colors.clay} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.noticeTitle}>
                    {profile.weather?.tempF != null
                      ? `${formatTemp(profile.weather.tempF, units)} today`
                      : 'Weather note'}
                  </Text>
                  <Text style={styles.noticeText}>{weatherAlert}</Text>
                </View>
              </View>
            ) : null}
          </>
        ) : (
          <>
            {topCrop && topBucket && topNotPlanted ? (
              <TouchableOpacity style={styles.taskCard} onPress={() => onAddPhotoFor(topCrop)} accessibilityRole="button">
                <CropThumb crop={topCrop} />
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={styles.taskTitle}>{`Plant the ${cropInSentence(topCrop)}`}</Text>
                  <Text style={styles.taskDetail}>{topGuidance!.detail}</Text>
                </View>
                <Text style={styles.chevron}>›</Text>
              </TouchableOpacity>
            ) : null}
            {/* A plain to-do with a check, not a link (TestFlight note
                2026-11-20). Its id carries the date, so it's back tomorrow. */}
            {topCrop && topBucket && !topNotPlanted ? (
              <TouchableOpacity
                style={[styles.taskCard, checkOnDone && styles.taskCardDone]}
                onPress={() => handleToggle(checkOnId)}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: checkOnDone }}
              >
                <CropThumb crop={topCrop} />
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={[styles.taskTitle, checkOnDone && styles.taskTitleDone]}>
                    {`Go check on the ${cropInSentence(topCrop)}`}
                  </Text>
                  <Text style={styles.taskDetail}>
                    {seasonNote(profile, topCrop, today)?.detail ?? NEXT_ACTION[topCrop]?.[topBucket] ?? ''}
                  </Text>
                </View>
                <CheckCircle done={checkOnDone} />
              </TouchableOpacity>
            ) : null}

            {readyToPick.length > 0 ? (
              <>
                <Text style={styles.sectionLabel}>Ready to pick right now</Text>
                {readyToPick.map((c) => (
                  <TouchableOpacity
                    key={c}
                    style={styles.taskCard}
                    onPress={() => onAddPhotoFor(c)}
                    accessibilityRole="button"
                    accessibilityLabel={`${cropLabel(c)}, ready to pick. Open its page`}
                  >
                    <CropThumb crop={c} />
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <Text style={styles.taskTitle}>{cropLabel(c)}</Text>
                      <Text style={styles.taskDetail}>{STAGE_HEADLINE[c]?.w8 ?? ''}</Text>
                    </View>
                    <Text style={styles.chevron}>›</Text>
                  </TouchableOpacity>
                ))}
              </>
            ) : null}

            {nextReminder ? (
              <View style={styles.nextUpCard}>
                <View style={styles.nextUpHead}>
                  <Text style={styles.nextUpLabel}>Next up</Text>
                  <Text style={styles.nextUpDate}>
                    {new Date(nextReminder.dateISO).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric' })}
                  </Text>
                </View>
                <Text style={styles.nextUpTitle}>{nextReminder.title}</Text>
                <Text style={styles.nextUpBody}>{nextReminder.body}</Text>
              </View>
            ) : null}
          </>
        )}

        {todaysRecipe && onOpenRecipe ? (
          <TouchableOpacity
            style={styles.recipeCard}
            onPress={() => onOpenRecipe(recipeId(todaysRecipe))}
            accessibilityRole="button"
            accessibilityLabel={`Cook from your garden: ${todaysRecipe.title}, ${todaysRecipe.time}`}
          >
            {todaysRecipePhoto ? (
              <Image source={todaysRecipePhoto} style={styles.recipeThumb} accessibilityIgnoresInvertColors />
            ) : null}
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={styles.recipeEyebrow}>Cook from your garden</Text>
              <Text style={styles.recipeTitle} numberOfLines={3}>
                {todaysRecipe.title}
              </Text>
              <Text style={styles.recipeMeta}>
                {todaysRecipe.time} · {cropLabel(todaysRecipe.crop)}
              </Text>
            </View>
          </TouchableOpacity>
        ) : null}

        <TouchableOpacity style={styles.diagnoseRow} onPress={onOpenTriage} accessibilityRole="button">
          <IconCircle name="search" size={40} bg={colors.card} />
          <View style={{ flex: 1 }}>
            <Text style={styles.diagnoseTitle}>Something look off?</Text>
            <Text style={styles.diagnoseSub}>Diagnose a plant in a few taps</Text>
          </View>
          <Text style={styles.chevron}>›</Text>
        </TouchableOpacity>

        <View style={styles.spacer} />

        <View style={styles.buttonRow}>
          <PillButton label="Log a pick" variant="dark" icon="basket" onPress={onOpenAddHarvest} style={{ flex: 1 }} />
          <PillButton
            label="Add a photo"
            variant="outline"
            icon="camera"
            onPress={openAddPhoto}
            style={{ flex: 1 }}
          />
        </View>
      </ScrollView>

      <TabBar active={activeTab} onPress={onTabPress} />

      <Modal
        visible={photoPickerOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setPhotoPickerOpen(false)}
      >
        <TouchableOpacity
          style={styles.pickerBackdrop}
          activeOpacity={1}
          onPress={() => setPhotoPickerOpen(false)}
          accessible={false}
        >
          <TouchableOpacity activeOpacity={1} style={styles.pickerSheet} accessible={false}>
            <Text style={styles.pickerTitle}>Add a photo of</Text>
            <View style={styles.pillRow}>
              {photoCrops.map((c) => (
                <TouchableOpacity
                  key={c}
                  style={styles.pill}
                  onPress={() => {
                    setPhotoPickerOpen(false);
                    // Let the sheet finish closing first: an alert shown
                    // while it animates away can vanish on a real phone.
                    setTimeout(() => (onTakePhotoFor ?? onAddPhotoFor)(c), 450);
                  }}
                  accessibilityRole="button"
                >
                  <CropIcon crop={c} size={18} />
                  <Text style={styles.pillText}>{cropLabel(c)}</Text>
                </TouchableOpacity>
              ))}
            </View>
            {unplantedCount > 0 ? (
              <Text style={styles.pickerNote}>
                Only crops you've planted are listed. Mark one as planted on its page to add photos of it.
              </Text>
            ) : null}
          </TouchableOpacity>
        </TouchableOpacity>
      </Modal>
    </View>
  );
}

const COUNT_WORDS = ['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten'];
function countWords(n: number): string {
  return COUNT_WORDS[n] ?? String(n);
}

function CropThumb({ crop }: { crop: CropKey }) {
  const photo = cropPhoto(crop);
  return photo ? (
    <Image source={photo} style={styles.taskThumb} accessibilityIgnoresInvertColors />
  ) : (
    <IconCircle name="sprout" size={58} />
  );
}

// WMO weather interpretation codes (what Open-Meteo's `weather_code` returns)
// grouped into the handful of icons that actually read as distinct at a
// glance — see https://open-meteo.com/en/docs for the full code list.
function weatherIcon(code: number | null): IconName {
  if (code == null) return 'thermometer';
  if (code === 0) return 'sun';
  if (code === 1 || code === 2) return 'partSun';
  if (code === 3) return 'cloud';
  if (code === 45 || code === 48) return 'fog';
  if ([51, 53, 55, 56, 57, 61, 63, 65, 66, 67, 80, 81, 82].includes(code)) return 'rain';
  if ([71, 73, 75, 77, 85, 86].includes(code)) return 'snow';
  if ([95, 96, 99].includes(code)) return 'storm';
  return 'thermometer';
}

function weatherAgeLabel(weatherFetchedAt: string | null): string {
  if (!weatherFetchedAt) return 'weather hasn\'t loaded yet';
  const ageMs = Date.now() - new Date(weatherFetchedAt).getTime();
  const ageMin = Math.round(ageMs / 60000);
  if (ageMin < 1) return 'showing weather from just now';
  if (ageMin < 60) return `showing weather from ${ageMin} min ago`;
  const ageHr = Math.round(ageMin / 60);
  if (ageHr < 24) return `showing weather from ${ageHr} hr ago`;
  const ageDays = Math.round(ageHr / 24);
  return `showing weather from ${ageDays} ${ageDays === 1 ? 'day' : 'days'} ago`;
}

function lowerFirst(s: string): string {
  return s.charAt(0).toLowerCase() + s.slice(1);
}

function upperFirst(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/** Today's watering as one task: the bed's schedule and any tree soil
 * checks, with each crop's watering advice underneath, and one check for
 * the lot. Shown only on a day with watering to do (a rain day says so in
 * the header instead). */
function WateringRow({
  waterTasks,
  notes,
  done,
  onToggle,
}: {
  waterTasks: DailyTask[];
  notes: WateringNote[];
  done: boolean;
  onToggle: () => void;
}) {
  const bed = waterTasks.find((t) => t.id.startsWith('water-'));
  const trees = waterTasks.filter((t) => t.id.startsWith('treewater-'));
  const title = bed ? 'Water the garden' : soilCheckTitle(trees);
  const sub = bed ? bed.detail : null;
  const subParts = (sub ?? '').split(' · ').filter(Boolean).map((p) => (p === 'Morning' ? 'In the morning' : p));
  // Each line is a crop (bold) and what it needs, shown as a bulleted row
  // so long tips wrap under their own text instead of under the bullet.
  const lines: { crop: string | null; text: string }[] = [
    // A single berry is already named in the title.
    ...(!bed && trees.length === 1 && title !== 'Check your tree'
      ? [{ crop: null, text: 'Feel the soil, and water if it is dry' }]
      : trees.map((t) => ({ crop: upperFirst(t.title.replace(/^Water /, '')), text: 'check the soil, water if dry' }))),
    // Tips for crops in the bed, so only on a day the bed gets watered. They
    // used to land under "Check your trees" too, as if celery were one.
    ...(bed ? notes.map((n) => ({ crop: cropLabel(n.crop), text: lowerFirst(n.text) })) : []),
  ];
  const cropLines = lines.filter((l): l is { crop: string; text: string } => !!l.crop);
  return (
    <TouchableOpacity
      style={[styles.taskCard, styles.waterCard, done && styles.taskCardDone]}
      onPress={onToggle}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: done }}
      accessibilityLabel={`${title}${sub ? `, ${sub}` : ''}`}
    >
      <View style={[styles.taskMain, styles.waterTop]}>
        <IconCircle name="can" size={58} bg={colors.pine} color={colors.onPine} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={[styles.taskTitle, done && styles.taskTitleDone]}>{title}</Text>
          {/* Amount and time of day on their own lines, so "Morning" never
              wraps alone under the gallons. */}
          {subParts.map((p) => (
            <Text key={p} style={styles.taskDetail}>
              {p}
            </Text>
          ))}
          {lines
            .filter((l) => !l.crop)
            .map((l) => (
              <Text key={l.text} style={styles.taskDetail}>
                {l.text}
              </Text>
            ))}
        </View>
        <CheckCircle done={done} />
      </View>
      {/* Crop tips run the full width of the card, from the icon's left
          edge, so most fit on one line. */}
      {cropLines.length > 0 ? (
        <View style={styles.waterNotes}>
          {cropLines.map((l) => (
            <View key={l.crop} style={styles.waterNoteRow}>
              <View style={styles.waterNoteBullet}>
                <View style={styles.waterNoteDot} />
              </View>
              <Text style={styles.waterNoteText}>
                <Text style={styles.waterNoteCrop}>{l.crop}</Text>
                {`: ${l.text}`}
              </Text>
            </View>
          ))}
        </View>
      ) : null}
    </TouchableOpacity>
  );
}

function CheckCircle({ done }: { done: boolean }) {
  return (
    <View style={[styles.checkCircle, done && styles.checkCircleDone]}>
      {done ? <LineIcon name="check" size={17} color={colors.onPine} strokeWidth={2.6} /> : null}
    </View>
  );
}

// Crop tasks show the crop's photo; everything else a drawn icon on a
// soft green circle.
function TaskThumb({ task }: { task: DailyTask }) {
  const photo = task.crop ? cropPhoto(task.crop) : null;
  if (photo) {
    return <Image source={photo} style={styles.taskThumb} accessibilityIgnoresInvertColors />;
  }
  return <IconCircle glyph={task.icon} size={58} bg={colors.selectedBg} color={colors.pine} />;
}

function TaskRow({
  task,
  completedAt,
  onToggle,
  onOpenGuide,
  onOpenSoilGuide,
}: {
  task: DailyTask;
  completedAt: string | null;
  onToggle: () => void;
  onOpenGuide?: () => void;
  onOpenSoilGuide?: () => void;
}) {
  const done = !!completedAt;
  // The combined picking task: a line per crop under the title, laid out
  // like the watering card's crop tips.
  const lines = !done && task.lines?.length ? task.lines : null;
  return (
    <TouchableOpacity
      style={[styles.taskCard, lines && styles.waterCard, done && styles.taskCardDone]}
      onPress={onToggle}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: done }}
      accessibilityLabel={lines ? `${task.title}. ${task.detail}` : undefined}
    >
      <View style={[styles.taskMain, lines && styles.waterTop]}>
        <TaskThumb task={task} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={[styles.taskTitle, done && styles.taskTitleDone]}>{task.title}</Text>
          {done ? (
            <Text style={styles.taskDetail}>
              Done{' '}
              {new Date(completedAt as string).toLocaleTimeString(undefined, {
                hour: 'numeric',
                minute: '2-digit',
              })}
            </Text>
          ) : lines ? null : (
            <Text style={styles.taskDetail}>{task.detail}</Text>
          )}
          {!done && task.buyUrl ? (
            <View style={styles.buyRow}>
              <TouchableOpacity
                onPress={() => Linking.openURL(task.buyUrl!)}
                style={styles.buyNowPill}
                accessibilityRole="button"
                accessibilityLabel="Buy now on Amazon"
              >
                <Text style={styles.buyNowText}>Buy now</Text>
              </TouchableOpacity>
              <Text style={styles.affiliateNote}>Affiliate link</Text>
            </View>
          ) : null}
          {!done && task.guide && onOpenGuide ? (
            <TouchableOpacity onPress={onOpenGuide} style={styles.guidePill} accessibilityRole="button">
              <Text style={styles.guideText}>How to start seeds</Text>
            </TouchableOpacity>
          ) : null}
          {!done && task.soilGuide && onOpenSoilGuide ? (
            <TouchableOpacity onPress={onOpenSoilGuide} style={styles.guidePill} accessibilityRole="button">
              <Text style={styles.guideText}>How to build good soil</Text>
            </TouchableOpacity>
          ) : null}
        </View>
        <CheckCircle done={done} />
      </View>
      {lines ? (
        <View style={styles.waterNotes}>
          {lines.map((l) => (
            <View key={l.label} style={styles.waterNoteRow}>
              <View style={styles.waterNoteBullet}>
                <View style={styles.waterNoteDot} />
              </View>
              <Text style={styles.waterNoteText}>
                <Text style={styles.waterNoteCrop}>{l.label}</Text>
                {`: ${l.text}`}
              </Text>
            </View>
          ))}
        </View>
      ) : null}
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.paper },
  scroll: { flex: 1 },
  content: { flexGrow: 1, ...page },
  hero: {
    backgroundColor: colors.pine,
    // Smaller and calmer than build 35 (TestFlight 2026-11-20: the big
    // headline and box felt overwhelming).
    borderRadius: 24,
    paddingHorizontal: 16,
    paddingTop: 16,
    paddingBottom: 16,
    gap: 8,
  },
  heroTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  heroDate: { fontFamily: fonts.bodyBold, fontSize: 13.5, color: colors.pineFoot },
  heroWeather: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  heroWeatherText: { fontFamily: fonts.bodyBold, fontSize: 13.5, color: colors.onPine },
  heroWeatherHL: { fontFamily: fonts.body, fontSize: 12.5, color: colors.pineFoot },
  heroTitle: { fontFamily: fonts.heading, fontSize: 28, lineHeight: 32, color: colors.onPine },
  heroNote: { fontFamily: fonts.body, fontSize: 13.5, lineHeight: 19, color: colors.pineFoot },
  heroChip: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: colors.mustard,
    borderRadius: radius.pill,
    paddingVertical: 8,
    paddingHorizontal: 12,
  },
  heroChipText: { fontFamily: fonts.bodyBold, fontSize: 13, color: colors.ink },
  noticeCard: {
    flexDirection: 'row',
    gap: 12,
    alignItems: 'flex-start',
    backgroundColor: colors.card,
    borderRadius: 20,
    padding: 16,
  },
  noticeTitle: { fontFamily: fonts.bodyBold, fontSize: 14.5, color: colors.ink, marginBottom: 4 },
  noticeText: { flex: 1, fontFamily: fonts.body, fontSize: 13.5, lineHeight: 19, color: colors.inkSoft },
  errorText: { fontFamily: fonts.body, fontSize: 13, color: colors.clay },
  sectionLabel: {
    ...sectionHeading,
    fontFamily: fonts.bodyBold,
    fontSize: 12,
    letterSpacing: 0.7,
    textTransform: 'uppercase',
    color: colors.inkSoft,
  },
  taskCard: {
    backgroundColor: colors.card,
    borderRadius: 20,
    paddingVertical: 12,
    paddingLeft: 12,
    paddingRight: 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  taskCardDone: { opacity: 0.6 },
  taskMain: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12 },
  waterCard: { flexDirection: 'column', alignItems: 'stretch', gap: 8 },
  taskThumb: { width: 58, height: 58, borderRadius: 29, backgroundColor: colors.line },
  taskTitle: { fontFamily: fonts.bodyBold, fontSize: 15.5, lineHeight: 20, color: colors.ink },
  taskTitleDone: { textDecorationLine: 'line-through', color: colors.inkSoft },
  taskDetail: { fontFamily: fonts.body, fontSize: 13, lineHeight: 18, color: colors.inkSoft, marginTop: 4 },
  waterTop: { flex: 0 },
  waterNotes: { gap: 4 },
  waterNoteRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  waterNoteBullet: { height: 18, justifyContent: 'center' },
  waterNoteDot: { width: 5, height: 5, borderRadius: 2.5, backgroundColor: colors.pine },
  waterNoteText: { flex: 1, minWidth: 0, fontFamily: fonts.body, fontSize: 13, lineHeight: 18, color: colors.inkSoft },
  waterNoteCrop: { fontFamily: fonts.bodyBold, color: colors.ink },
  checkCircle: {
    width: 28,
    height: 28,
    borderRadius: 14,
    borderWidth: 2.5,
    borderColor: colors.ink,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkCircleDone: { backgroundColor: colors.pine, borderColor: colors.pine },
  buyRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 8 },
  buyNowPill: { borderWidth: 2, borderColor: colors.clay, borderRadius: radius.pill, paddingVertical: 4, paddingHorizontal: 12 },
  buyNowText: { fontFamily: fonts.bodyBold, fontSize: 12.5, color: colors.clay },
  affiliateNote: { fontFamily: fonts.body, fontSize: 11, color: colors.inkSoft },
  guidePill: {
    alignSelf: 'flex-start',
    marginTop: 8,
    borderWidth: 2,
    borderColor: colors.pine,
    borderRadius: radius.pill,
    paddingVertical: 4,
    paddingHorizontal: 12,
  },
  guideText: { fontFamily: fonts.bodyBold, fontSize: 12.5, color: colors.pine },
  chevron: { fontFamily: fonts.body, fontSize: 22, color: colors.inkSoft },
  nextUpCard: { backgroundColor: colors.card, borderRadius: 20, padding: 16, },
  nextUpHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 },
  nextUpLabel: { fontFamily: fonts.bodyBold, fontSize: 12, letterSpacing: 0.7, textTransform: 'uppercase', color: colors.pine },
  nextUpDate: { fontFamily: fonts.bodyBold, fontSize: 12.5, color: colors.inkSoft },
  nextUpTitle: { fontFamily: fonts.heading, fontSize: 21, lineHeight: 25, color: colors.ink },
  nextUpBody: { fontFamily: fonts.body, fontSize: 13.5, lineHeight: 19, color: colors.inkSoft, marginTop: 4 },
  frostFootnote: { fontFamily: fonts.body, fontSize: 12, lineHeight: 17, color: colors.inkSoft, },
  seedCard: { backgroundColor: colors.card, borderRadius: 24, padding: 16, gap: 12 },
  seedClose: { position: 'absolute', top: 10, right: 10, padding: 4, zIndex: 1 },
  seedHead: { flexDirection: 'row', alignItems: 'center', gap: 8, marginLeft: -10, paddingRight: 24 },
  seedEyebrow: { fontFamily: fonts.bodyBold, fontSize: 12, letterSpacing: 0.7, textTransform: 'uppercase', color: colors.pine, marginBottom: 4 },
  seedTitle: { fontFamily: fonts.heading, fontSize: 22, lineHeight: 26, color: colors.ink },
  seedBody: { fontFamily: fonts.body, fontSize: 14, lineHeight: 20, color: colors.inkSoft },
  seedButtons: { flexDirection: 'row', gap: 12 },
  recipeCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
    backgroundColor: colors.blush,
    borderRadius: 24,
    padding: 12,
  },
  recipeThumb: {
    width: 92,
    height: 104,
    borderTopLeftRadius: 46,
    borderTopRightRadius: 46,
    borderBottomLeftRadius: 14,
    borderBottomRightRadius: 14,
    backgroundColor: colors.line,
  },
  recipeEyebrow: { fontFamily: fonts.bodyBold, fontSize: 12, letterSpacing: 0.5, textTransform: 'uppercase', color: colors.pine },
  recipeTitle: { fontFamily: fonts.heading, fontSize: 22, lineHeight: 25, color: colors.ink, marginTop: 4 },
  recipeMeta: { fontFamily: fonts.body, fontSize: 13, color: colors.inkSoft, marginTop: 4 },
  diagnoseRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderRadius: 20,
    borderWidth: 2,
    borderColor: colors.line,
    paddingVertical: 12,
    paddingHorizontal: 12,
  },
  diagnoseTitle: { fontFamily: fonts.bodyBold, fontSize: 14.5, color: colors.ink },
  diagnoseSub: { fontFamily: fonts.body, fontSize: 12.5, color: colors.inkSoft, marginTop: 4 },
  spacer: { flex: 1, minHeight: 6 },
  buttonRow: { flexDirection: 'row', gap: 12, },
  pickerBackdrop: { flex: 1, backgroundColor: 'rgba(42,24,16,0.45)', justifyContent: 'flex-end' },
  pickerSheet: { backgroundColor: colors.paper, borderTopLeftRadius: 28, borderTopRightRadius: 28, padding: 16, paddingBottom: 32 },
  pickerNote: { fontFamily: fonts.body, fontSize: 13.5, lineHeight: 19, color: colors.inkSoft, marginTop: 16 },
  pickerTitle: { fontFamily: fonts.heading, fontSize: 26, color: colors.ink, marginBottom: 16 },
  pillRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: colors.card,
    borderRadius: radius.pill,
    paddingVertical: 8,
    paddingLeft: 8,
    paddingRight: 16,
  },
  pillText: { fontFamily: fonts.bodyBold, fontSize: 14, color: colors.ink },
});
