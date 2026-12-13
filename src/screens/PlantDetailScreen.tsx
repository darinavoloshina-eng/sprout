// PlantDetailScreen.tsx
// Screen 5a from the design handoff — the photo timeline as the app's
// retention spine. Real camera capture now exists (see api/photos.ts);
// timeline tiles and the hero box render an actual captured Image when a
// `uri` is present, falling back to the mockup's emoji-tile look when
// they're not (the default demo props still show the mock example content).

import React, { useState } from 'react';
import { Alert, Image, Linking, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { colors, fonts, radius, page, space } from '../theme';
import { IconCircle, KEYBOARD_DONE_ID, KeyboardDoneBar, noteDateLabel, PillButton, TabBar, TabKey } from '../components/ui';
import { confirmRemoveCrop } from '../components/confirmRemoveCrop';
import { cropPhoto } from '../cropPhotos';
import { GlyphIcon, LineIcon } from '../components/icons';
import { Recipe, recipeId } from '../content/recipes';
import { recipePhoto } from '../content/recipePhotos';
import { CropKey } from '../engines/scheduleEngine';
import { COMMISSION_NOTE } from '../affiliate';

export interface PhotoTile {
  day: number;
  icon?: string;
  uri?: string;
}

export interface NoteTile {
  id: string;
  text: string;
  dateISO: string;
}

export interface PlantDetailScreenProps {
  cropName?: string;
  cropIcon?: string;
  /** The crop itself, so the header can show its photo (cropIcon is the
   * emoji fallback for crops without one). */
  crop?: CropKey;
  /** Every recipe for this crop (star first), shown under "From the kitchen". */
  recipes?: Recipe[];
  onOpenRecipe?: (id: string) => void;
  dayNumber?: number;
  weekNumber?: number;
  stageLabel?: string;
  /** Overrides the computed "DAY n · WEEK n · STAGE" line — for real crop
   * data, where we only know a coarse planted bucket, not an exact day. */
  metaLine?: string;
  heroDateLabel?: string;
  /** Today's captured photo, if any — shown filling the hero box. */
  heroPhotoUri?: string;
  /** Replaces today's photo with a newly taken/picked one — same picker
   * flow as onAddPhoto, just named separately so the hero can offer both
   * "Retake" and "Delete" once a photo already exists today, rather than
   * a single ambiguous tap-to-replace. */
  onRetakePhoto?: () => void;
  onDeletePhoto?: () => void;
  photoCountLabel?: string;
  timeline?: PhotoTile[];
  instructionTitle?: string;
  instructionDetail?: string;
  /** For crops that need feeding: the fertilizer to buy (see fertilizerFor). */
  fertilizer?: { label: string; url: string } | null;
  /** When the next feeding is, e.g. "Next feeding around April 12." */
  feedingWhen?: string | null;
  /** A feeding is due now, so the card says so instead of just "Feeding". */
  feedingDue?: boolean;
  stats?: { value: string; label: string }[];
  /** Newest-first — see App.tsx's plantDetailProps. */
  notes?: NoteTile[];
  onAddNote?: (text: string) => void;
  onEditNote?: (id: string, text: string) => void;
  onDeleteNote?: (id: string) => void;
  onBack: () => void;
  onAddPhoto?: () => void;
  onPlayTimeline?: () => void;
  /** Opens the plant check (TriageScreen) already set to this crop. */
  onDiagnose?: () => void;
  /** This crop's start-indoors → harden-off → transplant dates, when it's
   * a not-yet-planted crop that can be started from seed. Shown even when
   * skipped (seedStartSkipped), so the choice can be undone. */
  seedSteps?: { title: string; dateLabel: string; done: boolean }[];
  seedStartSkipped?: boolean;
  onToggleIndoorStart?: () => void;
  onOpenSeedGuide?: () => void;
  /** Takes the crop off My Garden. Asks first. */
  onRemove?: () => void;
  activeTab?: TabKey;
  onTabPress?: (tab: TabKey) => void;
}

const DEFAULT_TIMELINE: PhotoTile[] = [
  { day: 1, icon: '🌱' },
  { day: 24, icon: '🌿' },
  { day: 52, icon: '🪴' },
  { day: 78, icon: '🌼' },
  { day: 111, icon: '🍅' },
];

const DEFAULT_STATS = [
  { value: '27', label: 'lbs picked' },
  { value: '18', label: 'tasks done' },
  { value: '~6', label: 'weeks left' },
];

export default function PlantDetailScreen({
  cropName = 'Tomatoes',
  cropIcon = '🍅',
  crop,
  recipes = [],
  onOpenRecipe,
  dayNumber = 111,
  weekNumber = 11,
  stageLabel = 'FRUITING',
  metaLine,
  heroDateLabel = 'AUG 20 · DAY 111',
  heroPhotoUri,
  onRetakePhoto,
  onDeletePhoto,
  photoCountLabel = '31 photos since May 2',
  timeline = DEFAULT_TIMELINE,
  instructionTitle = 'Feed 5-10-10, and pinch suckers if indeterminate',
  instructionDetail = 'High nitrogen now gives leaves, not fruit. On indeterminate varieties, snap out the shoots in each stem-branch V to push energy into the fruit already set. Leave determinate plants alone: pruning costs you yield.',
  fertilizer,
  feedingWhen,
  feedingDue,
  stats = DEFAULT_STATS,
  notes = [],
  onAddNote,
  onEditNote,
  onDeleteNote,
  onBack,
  onAddPhoto,
  onPlayTimeline,
  onDiagnose,
  seedSteps,
  seedStartSkipped,
  onToggleIndoorStart,
  onOpenSeedGuide,
  onRemove,
  activeTab = 'garden',
  onTabPress,
}: PlantDetailScreenProps) {
  const currentDay = timeline[timeline.length - 1]?.day;
  const [draftNote, setDraftNote] = useState('');
  const [editingNoteId, setEditingNoteId] = useState<string | null>(null);

  function startEditNote(note: NoteTile) {
    setEditingNoteId(note.id);
    setDraftNote(note.text);
  }

  function cancelEditNote() {
    setEditingNoteId(null);
    setDraftNote('');
  }

  function saveNote() {
    const text = draftNote.trim();
    if (!text) return;
    if (editingNoteId) {
      onEditNote?.(editingNoteId, text);
    } else {
      onAddNote?.(text);
    }
    setDraftNote('');
    setEditingNoteId(null);
  }

  function confirmDeleteNote(id: string) {
    Alert.alert("Delete this note?", "This can't be undone.", [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () => {
          if (editingNoteId === id) cancelEditNote();
          onDeleteNote?.(id);
        },
      },
    ]);
  }

  function confirmDeletePhoto() {
    Alert.alert("Delete today's photo?", "This can't be undone.", [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: onDeletePhoto },
    ]);
  }

  // The header shows today's photo when there is one, else the crop's own.
  const cropImage = crop ? cropPhoto(crop) : null;
  const heroSource = heroPhotoUri ? { uri: heroPhotoUri } : cropImage;
  const meta = metaLine ?? `DAY ${dayNumber} · WEEK ${weekNumber} · ${stageLabel}`;
  const metaParts = meta.split(' · ');
  const planted = metaParts.length > 1 ? metaParts[0] : null;
  const planted0 = planted ? planted.charAt(0).toUpperCase() + planted.slice(1).toLowerCase() : null;

  return (
    <View style={styles.screen}>
      <ScrollView style={styles.scroll} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets>
        <View style={styles.hero}>
          <TouchableOpacity onPress={onBack} accessibilityRole="button" hitSlop={10} style={{ alignSelf: 'flex-start' }}>
            <Text style={styles.heroBack}>‹ My Garden</Text>
          </TouchableOpacity>
          {/* A full-width photo on top, words underneath (TestFlight note
              2026-11-20: the small side-by-side arch looked squeezed). */}
          {heroSource ? (
            <View style={styles.heroPhoto}>
              <Image
                source={heroSource}
                style={styles.heroPhotoImage}
                resizeMode="cover"
                accessibilityLabel={heroPhotoUri ? "Today's photo" : cropName}
              />
            </View>
          ) : (
            <View style={[styles.heroPhoto, styles.heroPhotoEmpty]}>
              <LineIcon name="sprout" size={44} color={colors.pine} />
            </View>
          )}
          <View>
            <View style={styles.heroText}>
              {planted0 ? <Text style={styles.heroEyebrow}>Planted {planted0}</Text> : null}
              <Text style={styles.heroName}>{cropName}</Text>
              {instructionTitle ? (
                <View style={styles.heroChip}>
                  <Text style={styles.heroChipText}>{instructionTitle}</Text>
                </View>
              ) : null}
            </View>
          </View>
        </View>

        <View style={styles.statsRow}>
          {stats.map((s) => (
            <View key={s.label} style={styles.statTile}>
              <Text style={styles.statValue}>{s.value}</Text>
              <Text style={styles.statLabel}>{s.label}</Text>
            </View>
          ))}
        </View>

        {instructionDetail ? (
          <View style={styles.card}>
            <Text style={styles.cardTitle}>This week</Text>
            <Text style={styles.cardBody}>{instructionDetail}</Text>
          </View>
        ) : null}

        {seedSteps ? (
          <View style={styles.card}>
            <Text style={styles.cardEyebrow}>Starting from seed</Text>
            {seedStartSkipped ? (
              <Text style={styles.cardBody}>
                You're buying seedlings or sowing outside, so there are no indoor steps for this crop.
              </Text>
            ) : (
              <>
                {seedSteps.map((s) => (
                  <View key={s.title} style={styles.seedStepRow}>
                    <View style={[styles.seedDot, s.done && styles.seedDotDone]}>
                      {s.done ? <LineIcon name="check" size={12} color={colors.onPine} strokeWidth={2.8} /> : null}
                    </View>
                    <Text style={[styles.seedStepTitle, s.done && styles.seedStepDone]}>{s.title}</Text>
                    <Text style={styles.seedStepDate}>{s.dateLabel}</Text>
                  </View>
                ))}
                {onOpenSeedGuide ? (
                  <TouchableOpacity onPress={onOpenSeedGuide} style={styles.linkRow} accessibilityRole="button">
                    <IconCircle name="book" size={38} />
                    <View style={{ flex: 1 }}>
                      <Text style={styles.linkTitle}>How to start seeds</Text>
                      <Text style={styles.linkSub}>What you need, in five easy steps</Text>
                    </View>
                    <Text style={styles.chevron}>›</Text>
                  </TouchableOpacity>
                ) : null}
              </>
            )}
            {onToggleIndoorStart ? (
              <TouchableOpacity onPress={onToggleIndoorStart} accessibilityRole="button">
                <Text style={styles.textLink}>
                  {seedStartSkipped ? 'Start from seed indoors instead' : 'Buying seedlings instead? Skip indoor steps'}
                </Text>
              </TouchableOpacity>
            ) : null}
          </View>
        ) : null}

        {fertilizer ? (
          <View style={[styles.card, styles.feedRow]}>
            <IconCircle name="flask" size={42} />
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={styles.linkTitle}>{feedingDue ? 'Needs feeding' : 'Feeding'}</Text>
              <Text style={styles.linkSub}>
                {feedingWhen ?? "We'll remind you on Home when it's time."} A good match: {fertilizer.label}.
              </Text>
            </View>
            <TouchableOpacity
              onPress={() => Linking.openURL(fertilizer.url)}
              style={styles.feedBuy}
              accessibilityRole="button"
              accessibilityLabel={`Shop ${fertilizer.label} on Amazon`}
            >
              <Text style={styles.feedBuyText}>Shop</Text>
            </TouchableOpacity>
          </View>
        ) : null}
        {fertilizer ? <Text style={styles.feedNote}>{COMMISSION_NOTE}</Text> : null}

        {recipes.length === 1 && onOpenRecipe ? (
          <TouchableOpacity
            style={styles.recipeCard}
            onPress={() => onOpenRecipe(recipeId(recipes[0]))}
            accessibilityRole="button"
            accessibilityLabel={`From the kitchen: ${recipes[0].title}, ${recipes[0].time}`}
          >
            {recipePhoto(recipeId(recipes[0])) ? (
              <Image source={recipePhoto(recipeId(recipes[0]))!} style={styles.recipeThumb} accessibilityIgnoresInvertColors />
            ) : null}
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={styles.recipeEyebrow}>From the kitchen</Text>
              <Text style={styles.recipeTitle} numberOfLines={3}>
                {recipes[0].title}
              </Text>
              <Text style={styles.recipeMeta}>
                {recipes[0].time} · {recipes[0].serves}
              </Text>
            </View>
          </TouchableOpacity>
        ) : null}
        {/* Several recipes: one green card with a row for each, not a stack
            of separate cards. */}
        {recipes.length > 1 && onOpenRecipe ? (
          <View style={styles.recipeList}>
            <Text style={styles.recipeEyebrow}>From the kitchen</Text>
            {recipes.map((r, i) => {
              const photo = recipePhoto(recipeId(r));
              return (
                <TouchableOpacity
                  key={recipeId(r)}
                  style={[styles.recipeRow, i > 0 && styles.recipeRowDivider]}
                  onPress={() => onOpenRecipe(recipeId(r))}
                  accessibilityRole="button"
                  accessibilityLabel={`${r.title}, ${r.time}`}
                >
                  {photo ? <Image source={photo} style={styles.recipeRowThumb} accessibilityIgnoresInvertColors /> : null}
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={styles.recipeRowTitle} numberOfLines={2}>
                      {r.title}
                    </Text>
                    <Text style={styles.recipeMeta}>
                      {r.time} · {r.serves}
                    </Text>
                  </View>
                  <Text style={styles.recipeChevron}>›</Text>
                </TouchableOpacity>
              );
            })}
          </View>
        ) : null}

        <View style={styles.card}>
          <View style={styles.photosHead}>
            <Text style={styles.cardTitle}>Your photos</Text>
            {timeline.length > 0 && onPlayTimeline ? (
              <TouchableOpacity onPress={onPlayTimeline} accessibilityRole="button" hitSlop={8}>
                <Text style={styles.textLinkPlain}>Play</Text>
              </TouchableOpacity>
            ) : null}
          </View>
          <Text style={styles.linkSub}>{photoCountLabel}</Text>
          {timeline.length > 0 ? (
            <View style={styles.timelineRow}>
              {timeline.map((tile) => {
                const isCurrent = tile.day === currentDay;
                return (
                  <View key={tile.day} style={[styles.tile, isCurrent && styles.tileCurrent]}>
                    {tile.uri ? (
                      <Image source={{ uri: tile.uri }} style={styles.tileImage} />
                    ) : (
                      <GlyphIcon glyph={tile.icon ?? '🌱'} size={22} color={colors.pine} />
                    )}
                    <Text style={[styles.tileLabel, tile.uri && styles.tileLabelOnImage]}>Day {tile.day}</Text>
                  </View>
                );
              })}
            </View>
          ) : null}
          {heroPhotoUri ? (
            <View style={styles.photoActions}>
              <TouchableOpacity onPress={onRetakePhoto} accessibilityRole="button">
                <Text style={styles.textLinkPlain}>Retake today's photo</Text>
              </TouchableOpacity>
              <TouchableOpacity onPress={confirmDeletePhoto} accessibilityRole="button">
                <Text style={styles.textLinkDelete}>Delete it</Text>
              </TouchableOpacity>
            </View>
          ) : null}
        </View>

        {!heroPhotoUri && onAddPhoto ? (
          <PillButton variant="dark" icon="camera" label="Add today's photo" onPress={onAddPhoto} />
        ) : null}

        {onDiagnose ? (
          <TouchableOpacity style={styles.diagnoseRow} onPress={onDiagnose} accessibilityRole="button">
            <IconCircle name="search" size={40} bg={colors.card} />
            <View style={{ flex: 1 }}>
              <Text style={styles.linkTitle}>Something look off?</Text>
              <Text style={styles.linkSub}>Diagnose this plant in a few taps</Text>
            </View>
            <Text style={styles.chevron}>›</Text>
          </TouchableOpacity>
        ) : null}

        <View style={styles.card}>
          <Text style={styles.cardTitle}>Notes and learnings</Text>
          <Text style={styles.linkSub}>Jot down anything worth remembering next season.</Text>

          {notes.length > 0 ? (
            <View style={styles.notesList}>
              {notes.map((n) => (
                <View key={n.id} style={[styles.noteRow, editingNoteId === n.id && styles.noteRowEditing]}>
                  <Text style={styles.noteDate}>{noteDateLabel(n.dateISO)}</Text>
                  <Text style={styles.noteText}>{n.text}</Text>
                  <View style={styles.noteActions}>
                    <TouchableOpacity
                      onPress={() => startEditNote(n)}
                      accessibilityRole="button"
                      accessibilityLabel="Edit note"
                      hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                    >
                      <Text style={styles.textLinkPlain}>Edit</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      onPress={() => confirmDeleteNote(n.id)}
                      accessibilityRole="button"
                      accessibilityLabel="Delete note"
                      hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                    >
                      <Text style={styles.textLinkDelete}>Delete</Text>
                    </TouchableOpacity>
                  </View>
                </View>
              ))}
            </View>
          ) : null}

          {editingNoteId ? (
            <View style={styles.editingBanner}>
              <Text style={styles.editingBannerText}>Editing note</Text>
              <TouchableOpacity onPress={cancelEditNote} accessibilityRole="button">
                <Text style={styles.textLinkPlain}>Cancel</Text>
              </TouchableOpacity>
            </View>
          ) : null}

          <View style={styles.noteInputRow}>
            <TextInput
              style={styles.noteInput}
              value={draftNote}
              onChangeText={setDraftNote}
              placeholder="Add a note..."
              placeholderTextColor={colors.inkSoft}
              multiline
              inputAccessoryViewID={KEYBOARD_DONE_ID}
              accessibilityLabel="New note"
            />
            <PillButton
              small
              label={editingNoteId ? 'Update' : 'Save'}
              onPress={saveNote}
              disabled={!draftNote.trim()}
            />
          </View>
        </View>

        {onRemove ? (
          <TouchableOpacity
            onPress={() => confirmRemoveCrop(cropName, onRemove)}
            style={styles.removeLink}
            accessibilityRole="button"
          >
            <Text style={styles.removeText}>Remove from my garden</Text>
          </TouchableOpacity>
        ) : null}
      </ScrollView>
      <KeyboardDoneBar />

      <TabBar active={activeTab} onPress={onTabPress} />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.paper },
  scroll: { flex: 1 },
  content: { ...page },
  hero: { backgroundColor: colors.pine, borderRadius: 30, padding: 16, gap: 16 },
  heroBack: { fontFamily: fonts.bodyBold, fontSize: 14, color: colors.onPine },
  heroPhotoImage: { position: 'absolute', top: 0, left: 0, width: '100%', height: '100%' },
  heroPhoto: {
    alignSelf: 'stretch',
    height: 230,
    borderRadius: 22,
    overflow: 'hidden',
    backgroundColor: colors.line,
  },
  heroPhotoEmpty: { alignItems: 'center', justifyContent: 'center', backgroundColor: colors.selectedBg },
  heroText: { minWidth: 0 },
  heroEyebrow: { fontFamily: fonts.bodyBold, fontSize: 13, color: colors.pineFoot },
  heroName: { fontFamily: fonts.heading, fontSize: 38, lineHeight: 40, color: colors.onPine, marginTop: 4 },
  heroChip: {
    alignSelf: 'flex-start',
    backgroundColor: colors.mustard,
    borderRadius: radius.pill,
    paddingVertical: 4,
    paddingHorizontal: 12,
    marginTop: 4,
  },
  heroChipText: { fontFamily: fonts.bodyBold, fontSize: 12.5, color: colors.ink },
  removeLink: { alignSelf: 'center', paddingVertical: 12, paddingHorizontal: 16 },
  removeText: { fontFamily: fonts.bodyBold, fontSize: 14, color: colors.clay },
  statsRow: { flexDirection: 'row', gap: 12 },
  statTile: { flex: 1, backgroundColor: colors.card, borderRadius: 18, padding: 12 },
  statValue: { fontFamily: fonts.heading, fontSize: 24, color: colors.ink },
  statLabel: { fontFamily: fonts.body, fontSize: 12, lineHeight: 16, color: colors.inkSoft, marginTop: 4 },
  card: { backgroundColor: colors.card, borderRadius: 20, padding: 16 },
  cardTitle: { fontFamily: fonts.heading, fontSize: 21, color: colors.ink, marginBottom: 4 },
  cardEyebrow: { fontFamily: fonts.bodyBold, fontSize: 12, letterSpacing: 0.7, textTransform: 'uppercase', color: colors.pine, marginBottom: 8 },
  cardBody: { fontFamily: fonts.body, fontSize: 14.5, lineHeight: 21, color: colors.inkSoft },
  seedStepRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8 },
  seedDot: { width: 20, height: 20, borderRadius: 10, borderWidth: 2, borderColor: colors.pine, alignItems: 'center', justifyContent: 'center' },
  seedDotDone: { backgroundColor: colors.pine },
  seedStepTitle: { flex: 1, fontFamily: fonts.bodySemiBold, fontSize: 14, color: colors.ink },
  seedStepDone: { color: colors.inkSoft, textDecorationLine: 'line-through' },
  seedStepDate: { fontFamily: fonts.bodyBold, fontSize: 13, color: colors.inkSoft },
  linkRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 12 },
  linkTitle: { fontFamily: fonts.bodyBold, fontSize: 15, color: colors.ink },
  linkSub: { fontFamily: fonts.body, fontSize: 13, lineHeight: 18, color: colors.inkSoft, marginTop: 4 },
  chevron: { fontFamily: fonts.body, fontSize: 22, color: colors.inkSoft },
  textLink: { fontFamily: fonts.bodyBold, fontSize: 13.5, color: colors.pine, textDecorationLine: 'underline', marginTop: 12 },
  textLinkPlain: { fontFamily: fonts.bodyBold, fontSize: 13.5, color: colors.pine },
  textLinkDelete: { fontFamily: fonts.bodyBold, fontSize: 13.5, color: colors.clay },
  feedRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  feedBuy: { borderWidth: 2, borderColor: colors.clay, borderRadius: radius.pill, paddingVertical: 8, paddingHorizontal: 16 },
  feedBuyText: { fontFamily: fonts.bodyBold, fontSize: 13, color: colors.clay },
  feedNote: { marginTop: -space.xs, fontFamily: fonts.body, fontSize: 11, color: colors.inkSoft, textAlign: 'right' },
  recipeCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
    backgroundColor: colors.pea,
    borderRadius: 24,
    padding: 12,
  },
  recipeThumb: {
    width: 84,
    height: 96,
    borderTopLeftRadius: 42,
    borderTopRightRadius: 42,
    borderBottomLeftRadius: 14,
    borderBottomRightRadius: 14,
    backgroundColor: colors.line,
  },
  recipeEyebrow: { fontFamily: fonts.bodyBold, fontSize: 12, letterSpacing: 0.5, textTransform: 'uppercase', color: colors.peaInk },
  recipeTitle: { fontFamily: fonts.heading, fontSize: 21, lineHeight: 24, color: colors.ink, marginTop: 4 },
  recipeMeta: { fontFamily: fonts.body, fontSize: 13, color: colors.peaInk, marginTop: 4 },
  recipeList: { backgroundColor: colors.pea, borderRadius: 24, paddingHorizontal: 16, paddingTop: 16, paddingBottom: 4 },
  recipeRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12 },
  recipeRowDivider: { borderTopWidth: 1, borderTopColor: 'rgba(42, 24, 16, 0.12)' },
  recipeRowThumb: {
    width: 56,
    height: 64,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    borderBottomLeftRadius: 10,
    borderBottomRightRadius: 10,
    backgroundColor: colors.line,
  },
  recipeRowTitle: { fontFamily: fonts.heading, fontSize: 18, lineHeight: 22, color: colors.ink },
  recipeChevron: { fontFamily: fonts.body, fontSize: 22, color: colors.peaInk },
  photosHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' },
  timelineRow: { flexDirection: 'row', gap: 8, marginTop: 12 },
  tile: {
    flex: 1,
    aspectRatio: 0.8,
    borderRadius: 14,
    backgroundColor: colors.selectedBg,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  tileCurrent: { borderWidth: 2.5, borderColor: colors.mustard },
  tileImage: { ...StyleSheet.absoluteFillObject },
  tileLabel: { position: 'absolute', bottom: 5, fontFamily: fonts.bodyBold, fontSize: 10, color: colors.inkSoft },
  tileLabelOnImage: { color: colors.onPine, textShadowColor: 'rgba(0,0,0,0.5)', textShadowRadius: 3 },
  photoActions: { flexDirection: 'row', gap: 16, marginTop: 12 },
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
  notesList: { gap: 8, marginTop: 12 },
  noteRow: { backgroundColor: colors.paper, borderRadius: 14, padding: 12 },
  noteRowEditing: { borderWidth: 2, borderColor: colors.pine },
  noteText: { fontFamily: fonts.body, fontSize: 14, lineHeight: 20, color: colors.ink },
  noteDate: { fontFamily: fonts.bodyBold, fontSize: 11.5, color: colors.inkSoft, marginBottom: 4 },
  noteActions: { flexDirection: 'row', gap: 16, marginTop: 8 },
  editingBanner: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 12 },
  editingBannerText: { fontFamily: fonts.bodyBold, fontSize: 13, color: colors.inkSoft },
  noteInputRow: { flexDirection: 'row', alignItems: 'flex-end', gap: 8, marginTop: 12 },
  noteInput: {
    flex: 1,
    minHeight: 44,
    fontFamily: fonts.body,
    fontSize: 14.5,
    color: colors.ink,
    backgroundColor: colors.paper,
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingTop: 12,
    paddingBottom: 12,
  },
});
