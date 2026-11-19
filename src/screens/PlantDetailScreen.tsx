// PlantDetailScreen.tsx
// Screen 5a from the design handoff — the photo timeline as the app's
// retention spine. Real camera capture now exists (see api/photos.ts);
// timeline tiles and the hero box render an actual captured Image when a
// `uri` is present, falling back to the mockup's emoji-tile look when
// they're not (the default demo props still show the mock example content).

import React, { useState } from 'react';
import { Alert, Image, Linking, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { colors, fonts, radius, space } from '../theme';
import { CropIcon, TabBar, TabKey } from '../components/ui';
import { LineIcon } from '../components/icons';
import { Recipe } from '../content/recipes';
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
  /** This crop's star recipe, if it has one: a "From the kitchen" card. */
  recipe?: Recipe | null;
  onOpenRecipe?: () => void;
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
  recipe,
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

  return (
    <View style={styles.screen}>
      <ScrollView style={styles.scroll} contentContainerStyle={styles.content}>
        <View style={styles.headerRow}>
          <TouchableOpacity onPress={onBack} accessibilityRole="button" style={styles.backCircle}>
            <Text style={styles.backChevron}>‹</Text>
          </TouchableOpacity>
          <View style={styles.headerText}>
            <Text style={styles.cropName}>{cropName}</Text>
            <Text style={styles.cropMeta}>
              {metaLine ?? `DAY ${dayNumber} · WEEK ${weekNumber} · ${stageLabel}`}
            </Text>
          </View>
          {crop ? <CropIcon crop={crop} size={34} /> : <Text style={styles.headerIcon}>{cropIcon}</Text>}
        </View>

        <View style={styles.hero}>
          {heroPhotoUri ? (
            <>
              <Image source={{ uri: heroPhotoUri }} style={styles.heroImage} />
              <View style={styles.heroActions}>
                <TouchableOpacity style={styles.heroActionBtn} onPress={onRetakePhoto} accessibilityRole="button">
                  <Text style={styles.heroActionText}>Retake</Text>
                </TouchableOpacity>
                <TouchableOpacity style={styles.heroActionBtn} onPress={confirmDeletePhoto} accessibilityRole="button">
                  <Text style={styles.heroActionText}>Delete</Text>
                </TouchableOpacity>
              </View>
            </>
          ) : (
            <TouchableOpacity style={styles.heroEmpty} onPress={onAddPhoto} accessibilityRole="button">
              <LineIcon name="camera" size={30} color={colors.pine} />
              <Text style={styles.heroTitle}>Today's photo</Text>
              <Text style={styles.heroSub}>Tap to add</Text>
            </TouchableOpacity>
          )}
          <View style={styles.heroBadge}>
            <Text style={styles.heroBadgeText}>{heroDateLabel}</Text>
          </View>
        </View>

        <View>
          <View style={styles.timelineHeadRow}>
            <Text style={styles.timelineHead}>{photoCountLabel}</Text>
            {timeline.length > 0 && onPlayTimeline ? (
              <TouchableOpacity onPress={onPlayTimeline} accessibilityRole="button">
                <Text style={styles.playLink}>Play ▸</Text>
              </TouchableOpacity>
            ) : null}
          </View>
          {timeline.length > 0 ? (
            <View style={styles.timelineRow}>
              {timeline.map((tile) => {
                const isCurrent = tile.day === currentDay;
                return (
                  <View
                    key={tile.day}
                    style={[styles.tile, isCurrent ? styles.tileCurrent : styles.tileOld]}
                  >
                    {tile.uri ? (
                      <Image source={{ uri: tile.uri }} style={styles.tileImage} />
                    ) : (
                      <Text style={[styles.tileIcon, !isCurrent && styles.tileIconDim]}>
                        {tile.icon}
                      </Text>
                    )}
                    <Text
                      style={[
                        styles.tileLabel,
                        isCurrent && styles.tileLabelCurrent,
                        tile.uri && styles.tileLabelOnImage,
                      ]}
                    >
                      D{tile.day}
                    </Text>
                  </View>
                );
              })}
            </View>
          ) : null}
        </View>

        <View style={styles.instructionCard}>
          <Text style={styles.instructionTitle}>{instructionTitle}</Text>
          <Text style={styles.instructionDetail}>{instructionDetail}</Text>
        </View>

        {seedSteps ? (
          <View style={styles.seedCard}>
            <Text style={styles.seedEyebrow}>Starting from seed</Text>
            {seedStartSkipped ? (
              <Text style={styles.seedSkippedText}>
                You're buying seedlings or sowing outside, so there are no indoor steps for this crop.
              </Text>
            ) : (
              <>
                {seedSteps.map((s) => (
                  <View key={s.title} style={styles.seedStepRow}>
                    <View style={[styles.seedDot, s.done && styles.seedDotDone]}>
                      {s.done ? <Text style={styles.seedDotMark}>✓</Text> : null}
                    </View>
                    <Text style={[styles.seedStepTitle, s.done && styles.seedStepDone]}>{s.title}</Text>
                    <Text style={styles.seedStepDate}>{s.dateLabel}</Text>
                  </View>
                ))}
                {onOpenSeedGuide ? (
                  <TouchableOpacity onPress={onOpenSeedGuide} style={styles.seedGuideRow} accessibilityRole="button">
                    <View style={styles.seedGuideIcon}>
                      <Text style={styles.diagnoseIconText}>📖</Text>
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.seedGuideTitle}>How to start seeds</Text>
                      <Text style={styles.seedGuideSub}>What you need, in five easy steps</Text>
                    </View>
                    <Text style={styles.seedGuideChevron}>›</Text>
                  </TouchableOpacity>
                ) : null}
              </>
            )}
            {onToggleIndoorStart ? (
              <TouchableOpacity onPress={onToggleIndoorStart} accessibilityRole="button">
                <Text style={styles.seedSkipLink}>
                  {seedStartSkipped ? 'Start from seed indoors instead' : 'Buying seedlings instead? Skip indoor steps'}
                </Text>
              </TouchableOpacity>
            ) : null}
          </View>
        ) : null}

        {fertilizer ? (
          <View style={styles.feedRow}>
            <Text style={styles.feedIcon}>🧪</Text>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={styles.feedTitle}>Needs feeding</Text>
              <Text style={styles.feedSub}>{feedingWhen ?? "We'll remind you on Home when it's time."} A good match: {fertilizer.label}.</Text>
            </View>
            <TouchableOpacity onPress={() => Linking.openURL(fertilizer.url)} style={styles.feedBuy} accessibilityRole="button" accessibilityLabel={`Shop ${fertilizer.label} on Amazon`}>
              <Text style={styles.feedBuyText}>Shop</Text>
            </TouchableOpacity>
          </View>
        ) : null}
        {fertilizer ? <Text style={styles.feedNote}>{COMMISSION_NOTE}</Text> : null}

        {recipe && onOpenRecipe ? (
          <TouchableOpacity
            style={styles.recipeCard}
            onPress={onOpenRecipe}
            accessibilityRole="button"
            accessibilityLabel={`From the kitchen: ${recipe.title}, ${recipe.time}`}
          >
            {recipePhoto(recipe.crop) ? (
              <Image source={recipePhoto(recipe.crop)!} style={styles.recipeThumb} accessibilityIgnoresInvertColors />
            ) : null}
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={styles.recipeEyebrow}>From the kitchen</Text>
              <Text style={styles.recipeTitle} numberOfLines={3}>
                {recipe.title}
              </Text>
              <Text style={styles.recipeMeta}>{recipe.time} · {recipe.serves}</Text>
            </View>
            <Text style={styles.recipeChevron}>›</Text>
          </TouchableOpacity>
        ) : null}

        <View style={styles.statsRow}>
          {stats.map((s) => (
            <View key={s.label} style={styles.statTile}>
              <Text style={styles.statValue}>{s.value}</Text>
              <Text style={styles.statLabel}>{s.label}</Text>
            </View>
          ))}
        </View>

        {heroPhotoUri || onAddPhoto ? (
          <TouchableOpacity
            style={styles.cta}
            onPress={heroPhotoUri ? onRetakePhoto : onAddPhoto}
            accessibilityRole="button"
          >
            <View style={styles.ctaInner}>
              <LineIcon name="camera" size={19} color={colors.ink} />
              <Text style={styles.ctaText}>{heroPhotoUri ? "Retake today's photo" : "Add today's photo"}</Text>
            </View>
          </TouchableOpacity>
        ) : null}

        {onDiagnose ? (
          <TouchableOpacity style={styles.diagnoseRow} onPress={onDiagnose} accessibilityRole="button">
            <View style={styles.diagnoseIconWrap}>
              <LineIcon name="search" size={20} color={colors.pine} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.diagnoseTitle}>Diagnose this plant</Text>
              <Text style={styles.diagnoseSub}>Something look wrong? Figure out what's going on.</Text>
            </View>
            <Text style={styles.diagnoseChevron}>›</Text>
          </TouchableOpacity>
        ) : null}

        <View style={styles.notesSection}>
          <Text style={styles.notesHeading}>Notes & learnings</Text>
          <Text style={styles.notesSub}>Jot down anything worth remembering next season.</Text>

          {notes.length > 0 ? (
            <View style={styles.notesList}>
              {notes.map((n) => (
                <View key={n.id} style={[styles.noteRow, editingNoteId === n.id && styles.noteRowEditing]}>
                  <Text style={styles.noteText}>{n.text}</Text>
                  <View style={styles.noteActions}>
                    <TouchableOpacity
                      onPress={() => startEditNote(n)}
                      accessibilityRole="button"
                      accessibilityLabel="Edit note"
                      hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                    >
                      <Text style={styles.noteActionText}>Edit</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      onPress={() => confirmDeleteNote(n.id)}
                      accessibilityRole="button"
                      accessibilityLabel="Delete note"
                      hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                    >
                      <Text style={styles.noteActionTextDelete}>Delete</Text>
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
                <Text style={styles.editingCancelText}>Cancel</Text>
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
              accessibilityLabel="New note"
            />
            <TouchableOpacity
              style={[styles.noteSaveButton, !draftNote.trim() && styles.noteSaveButtonDisabled]}
              onPress={saveNote}
              disabled={!draftNote.trim()}
              accessibilityRole="button"
            >
              <Text style={styles.noteSaveButtonText}>{editingNoteId ? 'Update' : 'Save'}</Text>
            </TouchableOpacity>
          </View>
        </View>
      </ScrollView>

      <TabBar active={activeTab} onPress={onTabPress} />
    </View>
  );
}

const styles = StyleSheet.create({
  feedRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: colors.card,
    borderWidth: 1.5,
    borderColor: colors.line,
    borderRadius: radius.lg,
    padding: 14,
  },
  feedIcon: { fontSize: 22 },
  feedNote: { fontFamily: fonts.body, fontSize: 11, color: colors.inkSoft, opacity: 0.8, marginTop: -6, textAlign: 'right' },
  feedTitle: { fontFamily: fonts.bodyBold, fontSize: 14, color: colors.ink },
  feedSub: { fontFamily: fonts.body, fontSize: 12.5, lineHeight: 17, color: colors.inkSoft, marginTop: 2 },
  feedBuy: { borderWidth: 1.5, borderColor: colors.clay, borderRadius: radius.pill, paddingVertical: 6, paddingHorizontal: 14 },
  feedBuyText: { fontFamily: fonts.bodySemiBold, fontSize: 13, color: colors.clay },
  screen: { flex: 1, backgroundColor: colors.paper },
  scroll: { flex: 1 },
  content: {
    paddingHorizontal: space.xl,
    paddingTop: space.md,
    paddingBottom: space.xl,
    gap: 11,
  },
  headerRow: { flexDirection: 'row', alignItems: 'center', gap: 11 },
  backCircle: {
    width: 30,
    height: 30,
    borderRadius: 20,
    backgroundColor: colors.card,
    borderWidth: 1.5,
    borderColor: colors.line,
    alignItems: 'center',
    justifyContent: 'center',
  },
  backChevron: { fontFamily: fonts.body, fontSize: 14, color: colors.inkSoft },
  headerText: { flex: 1 },
  cropName: { fontFamily: fonts.heading, fontSize: 20, lineHeight: 22, color: colors.pine },
  cropMeta: {
    fontFamily: fonts.mono,
    fontSize: 11,
    color: colors.inkSoft,
    marginTop: 3,
  },
  headerIcon: { fontSize: 20 },
  hero: {
    backgroundColor: colors.paper,
    borderWidth: 1.5,
    borderColor: colors.line,
    borderRadius: 18,
    height: 186,
    position: 'relative',
    overflow: 'hidden',
  },
  heroEmpty: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
  },
  heroImage: { ...StyleSheet.absoluteFillObject, resizeMode: 'cover' },
  heroIcon: { fontSize: 26, opacity: 0.35 },
  heroTitle: { fontFamily: fonts.bodySemiBold, fontSize: 11.5, color: colors.inkSoft },
  heroSub: { fontFamily: fonts.body, fontSize: 10.5, color: colors.inkSoft },
  heroActions: {
    position: 'absolute',
    bottom: 11,
    right: 12,
    flexDirection: 'row',
    gap: 8,
  },
  heroActionBtn: {
    backgroundColor: 'rgba(20,80,63,0.86)',
    borderRadius: 10,
    paddingVertical: 7,
    paddingHorizontal: 12,
  },
  heroActionText: {
    fontFamily: fonts.bodySemiBold,
    fontSize: 12,
    color: colors.onPine,
  },
  heroBadge: {
    position: 'absolute',
    top: 11,
    left: 12,
    backgroundColor: 'rgba(20,80,63,0.86)',
    borderRadius: 8,
    paddingVertical: 4,
    paddingHorizontal: 8,
  },
  heroBadgeText: {
    fontFamily: fonts.monoSemiBold,
    fontSize: 10,
    letterSpacing: 0.6,
    color: colors.onPine,
  },
  timelineHeadRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    marginBottom: space.sm,
  },
  timelineHead: {
    fontFamily: fonts.bodySemiBold,
    fontSize: 11,
    letterSpacing: 0.5,
    textTransform: 'uppercase',
    color: colors.inkSoft,
  },
  playLink: { fontFamily: fonts.bodyBold, fontSize: 11, color: colors.mossGreen },
  timelineRow: { flexDirection: 'row', gap: 6 },
  tile: {
    flex: 1,
    // One photo shouldn't stretch into a full-width bar.
    maxWidth: 76,
    height: 56,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
    overflow: 'hidden',
    position: 'relative',
  },
  tileImage: { ...StyleSheet.absoluteFillObject, resizeMode: 'cover' },
  tileOld: {
    backgroundColor: colors.selectedBg,
    borderWidth: 1,
    borderColor: colors.line,
  },
  tileCurrent: {
    backgroundColor: colors.pine,
    borderWidth: 1,
    borderColor: colors.pine,
  },
  tileIcon: { fontSize: 15 },
  tileIconDim: { opacity: 0.4 },
  tileLabel: { fontFamily: fonts.monoSemiBold, fontSize: 10, color: colors.inkSoft },
  tileLabelCurrent: { color: colors.pineTag },
  tileLabelOnImage: {
    position: 'absolute',
    bottom: 3,
    color: '#fff',
    textShadowColor: 'rgba(0,0,0,0.6)',
    textShadowRadius: 3,
  },
  instructionCard: {
    backgroundColor: colors.pine,
    borderRadius: radius.xl,
    padding: 14,
  },
  instructionTitle: {
    fontFamily: fonts.bodyBold,
    fontSize: 15,
    color: colors.onPine,
    marginBottom: 4,
  },
  instructionDetail: {
    fontFamily: fonts.body,
    fontSize: 12,
    lineHeight: 18,
    color: colors.pineFoot,
  },
  statsRow: { flexDirection: 'row', gap: 9 },
  seedCard: {
    backgroundColor: colors.card,
    borderWidth: 1.5,
    borderColor: colors.line,
    borderRadius: radius.xl,
    padding: 14,
    gap: 10,
  },
  seedEyebrow: {
    fontFamily: fonts.monoSemiBold,
    fontSize: 10.5,
    letterSpacing: 1.2,
    textTransform: 'uppercase',
    color: colors.mossGreen,
  },
  seedStepRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  seedDot: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 2,
    borderColor: colors.mossGreen,
    alignItems: 'center',
    justifyContent: 'center',
  },
  seedDotDone: { backgroundColor: colors.mossGreen },
  seedDotMark: { color: colors.onPine, fontFamily: fonts.bodyBold, fontSize: 10 },
  seedStepTitle: { flex: 1, fontFamily: fonts.bodySemiBold, fontSize: 13, color: colors.ink },
  seedStepDone: { color: colors.inkSoft, textDecorationLine: 'line-through' },
  seedStepDate: { fontFamily: fonts.monoSemiBold, fontSize: 11, color: colors.inkSoft },
  seedSkippedText: { fontFamily: fonts.body, fontSize: 12.5, lineHeight: 18, color: colors.inkSoft },
  // A real button, not a text link: the step list above it is the "what",
  // this is the "how", and a small link got lost under it.
  seedGuideRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: colors.selectedBg,
    borderRadius: 20,
    padding: 11,
    paddingHorizontal: 12,
    marginTop: 2,
  },
  seedGuideIcon: {
    width: 36,
    height: 36,
    borderRadius: 11,
    backgroundColor: colors.card,
    alignItems: 'center',
    justifyContent: 'center',
  },
  seedGuideTitle: { fontFamily: fonts.bodyBold, fontSize: 14, color: colors.pine },
  seedGuideSub: { fontFamily: fonts.body, fontSize: 11.5, color: colors.inkSoft, marginTop: 2 },
  seedGuideChevron: { fontFamily: fonts.bodyBold, fontSize: 18, color: colors.mossGreen },
  seedSkipLink: { fontFamily: fonts.bodySemiBold, fontSize: 12, color: colors.inkSoft, textDecorationLine: 'underline' },
  statTile: {
    flex: 1,
    backgroundColor: colors.card,
    borderWidth: 1.5,
    borderColor: colors.line,
    borderRadius: radius.lg,
    paddingVertical: 11,
    paddingHorizontal: 12,
  },
  statValue: { fontFamily: fonts.monoSemiBold, fontSize: 17, color: colors.pine },
  statLabel: { fontFamily: fonts.body, fontSize: 10.5, color: colors.inkSoft, marginTop: 4 },
  cta: {
    backgroundColor: colors.mustard,
    borderRadius: 20,
    padding: 14,
    alignItems: 'center',
    marginBottom: 4,
  },
  ctaText: { fontFamily: fonts.bodyBold, fontSize: 14, color: colors.ink },
  // Same card as Home's "Diagnose a plant" row, so the two read as one feature.
  diagnoseRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: colors.card,
    borderWidth: 1.5,
    borderColor: colors.line,
    borderRadius: 20,
    padding: 13,
    paddingHorizontal: 14,
  },
  diagnoseIconWrap: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: colors.selectedBg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  diagnoseIconText: { fontSize: 17 },
  diagnoseTitle: { fontFamily: fonts.bodyBold, fontSize: 13.5, color: colors.ink },
  diagnoseSub: { fontFamily: fonts.body, fontSize: 11.5, color: colors.inkSoft, marginTop: 2 },
  diagnoseChevron: { fontFamily: fonts.body, fontSize: 15, color: colors.inkSoft },
  notesSection: {
    backgroundColor: colors.card,
    borderWidth: 1.5,
    borderColor: colors.line,
    borderRadius: radius.xl,
    padding: 14,
    gap: 10,
  },
  notesHeading: { fontFamily: fonts.bodyBold, fontSize: 13.5, color: colors.ink },
  notesSub: { fontFamily: fonts.body, fontSize: 11.5, lineHeight: 16, color: colors.inkSoft, marginTop: -4 },
  notesList: { gap: 10 },
  noteRow: { gap: 5 },
  noteRowEditing: { opacity: 0.5 },
  noteText: { fontFamily: fonts.body, fontSize: 13, lineHeight: 18, color: colors.ink },
  noteActions: { flexDirection: 'row', gap: 14 },
  noteActionText: { fontFamily: fonts.bodyBold, fontSize: 11, color: colors.mossGreen },
  noteActionTextDelete: { fontFamily: fonts.bodyBold, fontSize: 11, color: colors.clay },
  editingBanner: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  editingBannerText: {
    fontFamily: fonts.bodySemiBold,
    fontSize: 11,
    letterSpacing: 0.3,
    color: colors.inkSoft,
  },
  editingCancelText: { fontFamily: fonts.bodyBold, fontSize: 11, color: colors.mossGreen },
  noteInputRow: { flexDirection: 'row', gap: 8, alignItems: 'flex-end' },
  noteInput: {
    flex: 1,
    backgroundColor: colors.paper,
    borderWidth: 1.5,
    borderColor: colors.line,
    borderRadius: radius.md,
    paddingVertical: 10,
    paddingHorizontal: 12,
    fontFamily: fonts.body,
    fontSize: 13,
    color: colors.ink,
    minHeight: 42,
    maxHeight: 100,
  },
  noteSaveButton: {
    backgroundColor: colors.mossGreen,
    borderRadius: radius.md,
    paddingVertical: 11,
    paddingHorizontal: 16,
  },
  noteSaveButtonDisabled: { backgroundColor: colors.disabled },
  noteSaveButtonText: { fontFamily: fonts.bodyBold, fontSize: 13, color: colors.onPine },
  ctaInner: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  recipeCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: colors.pea,
    borderRadius: 24,
    padding: 10,
    paddingRight: 14,
  },
  recipeThumb: { width: 70, height: 82, borderTopLeftRadius: 35, borderTopRightRadius: 35, borderBottomLeftRadius: 14, borderBottomRightRadius: 14, backgroundColor: colors.line },
  recipeEyebrow: {
    fontFamily: fonts.bodyBold,
    fontSize: 11.5,
    letterSpacing: 0.7,
    textTransform: 'uppercase',
    color: colors.peaInk,
  },
  recipeTitle: { fontFamily: fonts.heading, fontSize: 20, lineHeight: 23, color: colors.ink, marginTop: 2 },
  recipeMeta: { fontFamily: fonts.body, fontSize: 13, color: colors.peaInk, marginTop: 3 },
  recipeChevron: { fontFamily: fonts.body, fontSize: 22, color: colors.ink },
});
