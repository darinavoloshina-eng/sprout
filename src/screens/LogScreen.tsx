// LogScreen.tsx
// Screen 5b from the design handoff — free to write, Pro to remember
// (year-over-year comparison is a Pro feature per the README's Free/Pro
// table). Fully real: every number comes from profile.harvests, which
// starts empty for a new garden, so the empty state is a real first-class
// case, not the mockup's fabricated "41 lbs" example season.
//
// compareToLastSeason is real too, gated behind profile.isPro (see
// PaywallScreen.tsx for what that flag actually is — a local preview, not
// a real subscription check). It needs harvests logged in two different
// calendar years to say anything, which a fresh install won't have — that
// empty state is handled explicitly rather than showing a blank card.

import React, { useState } from 'react';
import { Alert, Image, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { CropKey } from '../engines/scheduleEngine';
import { CropNote, GardenProfile, HarvestEntry } from '../types';
import { OwlMark } from '../components/OwlMark';
import { colors, fonts, radius, page, sectionHeading } from '../theme';
import { cropLabel } from '../cropMeta';
import { formatWeightLbs, UnitSystem } from '../utils/units';
import { CropIcon, IconCircle, KEYBOARD_DONE_ID, KeyboardDoneBar, noteDateLabel, PillButton, TabBar, TabKey } from '../components/ui';
import { formatDollars, pickValue, seasonTotals } from '../engines/kitchenEngine';
import { recipeFor, recipeId, recipesFor } from '../content/recipes';
import { recipePhoto } from '../content/recipePhotos';
import HarvestShareSheet from '../components/HarvestShareSheet';

interface SeasonCompare {
  totalLbsThisYear: number;
  totalLbsLastYear: number;
  cropSentence: string | null;
}

function dayOfYear(dateISO: string): number {
  const d = new Date(dateISO);
  const start = new Date(d.getFullYear(), 0, 1);
  return Math.floor((d.getTime() - start.getTime()) / 86400000);
}

function firstPickDayOfYear(list: HarvestEntry[], crop: CropKey): number | null {
  const forCrop = list
    .filter((h) => h.crop === crop)
    .sort((a, b) => new Date(a.dateISO).getTime() - new Date(b.dateISO).getTime());
  return forCrop.length > 0 ? dayOfYear(forCrop[0].dateISO) : null;
}

/** Compares this calendar year's harvests to last year's. Returns null if
 * there's nothing logged from last year to compare against yet. */
function compareToLastSeason(harvests: HarvestEntry[], now: Date): SeasonCompare | null {
  const thisYear = now.getFullYear();
  const thisYearHarvests = harvests.filter((h) => new Date(h.dateISO).getFullYear() === thisYear);
  const lastYearHarvests = harvests.filter((h) => new Date(h.dateISO).getFullYear() === thisYear - 1);
  if (lastYearHarvests.length === 0) return null;

  const totalLbsThisYear = thisYearHarvests.reduce((s, h) => s + h.weightLbs, 0);
  const totalLbsLastYear = lastYearHarvests.reduce((s, h) => s + h.weightLbs, 0);

  let cropSentence: string | null = null;
  let biggestShiftDays = 0;
  for (const crop of new Set(thisYearHarvests.map((h) => h.crop))) {
    const thisDay = firstPickDayOfYear(thisYearHarvests, crop);
    const lastDay = firstPickDayOfYear(lastYearHarvests, crop);
    if (thisDay == null || lastDay == null) continue;
    const diffDays = lastDay - thisDay; // positive = came earlier this year
    if (Math.abs(diffDays) > Math.abs(biggestShiftDays)) {
      biggestShiftDays = diffDays;
      const dir = diffDays > 0 ? 'earlier' : 'later';
      const n = Math.abs(diffDays);
      cropSentence = `Your first ${cropLabel(crop).toLowerCase()} came ${n} day${n === 1 ? '' : 's'} ${dir} than last year.`;
    }
  }

  return { totalLbsThisYear, totalLbsLastYear, cropSentence };
}

export interface LogScreenProps {
  profile: GardenProfile;
  onAddHarvest: () => void;
  onOpenPaywall: () => void;
  onOpenRecap: () => void;
  onAddNote?: (crop: CropKey, text: string) => void;
  onEditNote?: (id: string, text: string) => void;
  onDeleteNote?: (id: string) => void;
  onEditHarvest?: (id: string) => void;
  onDeleteHarvest?: (id: string) => void;
  onOpenRecipe?: (id: string) => void;
  activeTab?: TabKey;
  onTabPress?: (tab: TabKey) => void;
}

/** A note's crop, or "Whole garden" for a note not about one crop. */
function noteCropLabel(c: CropKey): string {
  return c === 'other' ? 'Whole garden' : cropLabel(c);
}

export default function LogScreen({
  profile,
  onAddHarvest,
  onOpenPaywall,
  onOpenRecap,
  onAddNote,
  onEditNote,
  onDeleteNote,
  onEditHarvest,
  onDeleteHarvest,
  onOpenRecipe,
  activeTab = 'log',
  onTabPress,
}: LogScreenProps) {
  const [editingNoteId, setEditingNoteId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState('');
  // Writing a new note right here: pick the crop it's about (or the whole
  // garden), type, Save.
  const gardenCrops = profile.crops.filter((c): c is CropKey => c !== 'other');
  const [newNote, setNewNote] = useState('');
  const [newNoteCrop, setNewNoteCrop] = useState<CropKey>(gardenCrops[0] ?? 'other');

  function addNote() {
    const text = newNote.trim();
    if (!text) return;
    onAddNote?.(newNoteCrop, text);
    setNewNote('');
  }

  function startEdit(note: CropNote) {
    setEditingNoteId(note.id);
    setEditDraft(note.text);
  }

  function cancelEdit() {
    setEditingNoteId(null);
    setEditDraft('');
  }

  function saveEdit() {
    const text = editDraft.trim();
    if (!text || !editingNoteId) return;
    onEditNote?.(editingNoteId, text);
    setEditingNoteId(null);
    setEditDraft('');
  }

  function confirmDelete(id: string) {
    Alert.alert("Delete this note?", "This can't be undone.", [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () => {
          if (editingNoteId === id) cancelEdit();
          onDeleteNote?.(id);
        },
      },
    ]);
  }

  function confirmDeleteHarvest(id: string) {
    Alert.alert('Delete this pick?', "It'll come off your season totals. This can't be undone.", [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => onDeleteHarvest?.(id) },
    ]);
  }

  // Newest first, across every crop — a running journal of the whole
  // garden, not just one plant's page (see PlantDetailScreen for the
  // per-crop version this mirrors).
  const notes = [...(profile.notes ?? [])].sort(
    (a, b) => new Date(b.dateISO).getTime() - new Date(a.dateISO).getTime()
  );

  const harvests = profile.harvests ?? [];
  const totalLbs = harvests.reduce((sum, h) => sum + h.weightLbs, 0);
  const units: UnitSystem = profile.units ?? 'imperial';

  const recent = [...harvests].sort(
    (a, b) => new Date(b.dateISO).getTime() - new Date(a.dateISO).getTime()
  );
  const year = new Date().getFullYear();
  const compare = compareToLastSeason(harvests, new Date());
  const season = seasonTotals(profile, year);
  const [shareOpen, setShareOpen] = useState(false);
  const cropCount = season.topCrops.length;

  // "Cook from your garden": every recipe for everything picked this
  // season, then for what's growing, newest picks first, each crop's
  // recipes together (its star first).
  const recipeCrops: CropKey[] = [];
  for (const c of [...recent.filter((h) => new Date(h.dateISO).getFullYear() === year).map((h) => h.crop), ...profile.crops]) {
    if (c !== 'other' && recipeFor(c) && !recipeCrops.includes(c as CropKey)) recipeCrops.push(c as CropKey);
  }
  const recipes = recipeCrops.flatMap((c) => recipesFor(c));

  function pickActions(h: HarvestEntry) {
    Alert.alert(h.note || cropLabel(h.crop), undefined, [
      { text: 'Edit', onPress: () => onEditHarvest?.(h.id) },
      { text: 'Delete', style: 'destructive', onPress: () => confirmDeleteHarvest(h.id) },
      { text: 'Cancel', style: 'cancel' },
    ]);
  }

  // Last thing in the Recent picks card, the same button as Save note below.
  const logButton = <PillButton small label="Log a pick" onPress={onAddHarvest} />;

  return (
    <View style={styles.screen}>
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets
      >
        <View style={styles.totalCard}>
          <Text style={styles.totalEyebrow}>Your harvest · {year} season</Text>
          <Text style={styles.totalTitle} numberOfLines={1} adjustsFontSizeToFit>
            {season.dollars > 0 ? `You grew ${formatDollars(season.dollars)} of food` : 'First pick is on the way!'}
          </Text>
          <Text style={styles.totalSub}>
            {totalLbs > 0
              ? `${formatWeightLbs(season.lbs, units)} from ${cropCount} ${cropCount === 1 ? 'crop' : 'crops'}. What it would cost to buy at the store.`
              : 'Each time you pick something, log it here and watch your season add up.'}
          </Text>
          {season.dollars > 0 ? (
            <View style={styles.totalButtons}>
              <PillButton small variant="dark" icon="sparkle" label="Share" onPress={() => setShareOpen(true)} />
              <PillButton small variant="outline" label="Season recap" onPress={onOpenRecap} />
            </View>
          ) : totalLbs > 0 ? (
            <View style={styles.totalButtons}>
              <PillButton small variant="outline" label="Season recap" onPress={onOpenRecap} />
            </View>
          ) : null}
        </View>

        {recipes.length > 0 && onOpenRecipe ? (
          <>
            <Text style={styles.sectionTitle}>Cook from your garden</Text>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.recipeRow}
              style={styles.recipeScroller}
            >
              {recipes.map((r, i) => {
                const photo = recipePhoto(recipeId(r));
                return (
                  <TouchableOpacity
                    key={recipeId(r)}
                    style={[styles.recipeCard, { backgroundColor: RECIPE_TINTS[i % RECIPE_TINTS.length] }]}
                    onPress={() => onOpenRecipe(recipeId(r))}
                    accessibilityRole="button"
                    accessibilityLabel={`${r.title}, ${r.time}`}
                  >
                    {photo ? <Image source={photo} style={styles.recipePhoto} accessibilityIgnoresInvertColors /> : null}
                    <Text style={styles.recipeTitle} numberOfLines={3}>
                      {r.title}
                    </Text>
                    <Text style={styles.recipeTime}>{r.time}</Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          </>
        ) : null}

        <Text style={styles.sectionTitle}>Recent picks</Text>
        {recent.length === 0 ? (
          <View style={[styles.emptyCard, { gap: 12 }]}>
            <View style={styles.emptyCardOwl}>
              <OwlMark size={44} />
              <Text style={[styles.emptyText, { flex: 1 }]}>Nothing logged yet. Every leaf counts.</Text>
            </View>
            {logButton}
          </View>
        ) : (
          <View style={styles.listCard}>
            {recent.map((h, i) => {
              const value = pickValue(h);
              return (
                <TouchableOpacity
                  key={h.id}
                  style={[styles.pickRow, i > 0 && styles.divider]}
                  onPress={() => pickActions(h)}
                  accessibilityRole="button"
                  accessibilityHint="Edit or delete this pick"
                >
                  <CropIcon crop={h.crop} size={34} />
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={styles.pickTitle}>{cropLabel(h.crop)}</Text>
                    <Text style={styles.pickSub} numberOfLines={1}>
                      {dayLabel(h.dateISO)}
                      {h.note && h.note !== cropLabel(h.crop) ? ` · ${h.note}` : ''}
                    </Text>
                  </View>
                  <View style={styles.pickRight}>
                    <Text style={styles.pickWeight}>{formatWeightLbs(h.weightLbs, units)}</Text>
                    {value > 0 ? <Text style={styles.pickValue}>about {formatDollars(value)}</Text> : null}
                  </View>
                </TouchableOpacity>
              );
            })}
            <View style={[styles.divider, styles.logButtonRow]}>{logButton}</View>
          </View>
        )}

        <Text style={styles.sectionTitle}>Notes and learnings</Text>
        {onAddNote ? (
          <View style={styles.composer}>
            <TextInput
              style={styles.composerInput}
              value={newNote}
              onChangeText={setNewNote}
              placeholder="What worked, what didn't, what to try next season…"
              placeholderTextColor={colors.inkSoft}
              multiline
              inputAccessoryViewID={KEYBOARD_DONE_ID}
              accessibilityLabel="New note"
            />
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.composerCrops}>
              {[...gardenCrops, 'other' as CropKey].map((c) => {
                const sel = newNoteCrop === c;
                return (
                  <TouchableOpacity
                    key={c}
                    style={[styles.composerChip, sel && styles.composerChipSelected]}
                    onPress={() => setNewNoteCrop(c)}
                    accessibilityRole="radio"
                    accessibilityState={{ selected: sel }}
                  >
                    <Text style={sel ? styles.composerChipTextSelected : styles.composerChipText}>{noteCropLabel(c)}</Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
            <PillButton small label="Save note" onPress={addNote} disabled={!newNote.trim()} />
          </View>
        ) : null}
        {notes.length === 0 ? (
          onAddNote ? null : (
            <View style={styles.emptyCard}>
              <Text style={styles.emptyText}>Nothing noted yet. Add one from any crop's page to remember it next season.</Text>
            </View>
          )
        ) : (
          <View style={styles.listCard}>
            {notes.map((n, i) => (
              <View key={n.id} style={[styles.noteRow, i > 0 && styles.divider]}>
                <CropIcon crop={n.crop} size={30} />
                <View style={{ flex: 1, minWidth: 0 }}>
                  <View style={styles.noteHead}>
                    <Text style={styles.pickTitle}>{noteCropLabel(n.crop)}</Text>
                    <Text style={styles.noteDate}>{noteDateLabel(n.dateISO)}</Text>
                  </View>
                  {editingNoteId === n.id ? (
                    <TextInput
                      style={styles.noteEditInput}
                      value={editDraft}
                      onChangeText={setEditDraft}
                      multiline
                      autoFocus
                      inputAccessoryViewID={KEYBOARD_DONE_ID}
                      accessibilityLabel="Edit note"
                    />
                  ) : (
                    <Text style={styles.noteText}>{n.text}</Text>
                  )}
                  <View style={styles.noteActions}>
                    {editingNoteId === n.id ? (
                      <>
                        <TouchableOpacity onPress={saveEdit} accessibilityRole="button">
                          <Text style={styles.noteActionText}>Save</Text>
                        </TouchableOpacity>
                        <TouchableOpacity onPress={cancelEdit} accessibilityRole="button">
                          <Text style={styles.noteActionTextMuted}>Cancel</Text>
                        </TouchableOpacity>
                      </>
                    ) : (
                      <>
                        <TouchableOpacity onPress={() => startEdit(n)} accessibilityRole="button">
                          <Text style={styles.noteActionText}>Edit</Text>
                        </TouchableOpacity>
                        <TouchableOpacity onPress={() => confirmDelete(n.id)} accessibilityRole="button">
                          <Text style={styles.noteActionTextDelete}>Delete</Text>
                        </TouchableOpacity>
                      </>
                    )}
                  </View>
                </View>
              </View>
            ))}
          </View>
        )}

        <View style={styles.compareCard}>
          <View style={styles.compareHeadRow}>
            <IconCircle name="book" size={34} bg={colors.selectedBg} />
            <Text style={styles.compareTitle}>Compare to last season</Text>
          </View>
          <Text style={styles.compareBody}>
            {compare
              ? `${formatWeightLbs(compare.totalLbsThisYear, units)} picked so far this year, vs ${formatWeightLbs(
                  compare.totalLbsLastYear,
                  units
                )} by this point last year.${compare.cropSentence ? ` ${compare.cropSentence}` : ''}`
              : "Nothing to compare yet, this needs a harvest logged in a previous year. Check back once you've made it through a second season."}
          </Text>
        </View>
      </ScrollView>

      <KeyboardDoneBar />
      <HarvestShareSheet profile={profile} visible={shareOpen} onClose={() => setShareOpen(false)} />
      <TabBar active={activeTab} onPress={onTabPress} />
    </View>
  );
}

const RECIPE_TINTS = [colors.blush, colors.pea, colors.card];

/** "Today", "Yesterday", a weekday this week, else "Nov 3". */
function dayLabel(dateISO: string): string {
  const d = new Date(dateISO);
  const now = new Date();
  const start = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const days = Math.round((start(now) - start(d)) / 86400000);
  if (days === 0) return 'Today';
  if (days === 1) return 'Yesterday';
  if (days > 1 && days < 7) return d.toLocaleDateString(undefined, { weekday: 'long' });
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.paper },
  scroll: { flex: 1 },
  content: { ...page },
  divider: { borderTopWidth: 1, borderTopColor: colors.line },
  totalCard: { backgroundColor: colors.mustard, borderRadius: 28, paddingHorizontal: 16, paddingTop: 16, paddingBottom: 16 },
  totalEyebrow: { fontFamily: fonts.bodyBold, fontSize: 13, color: colors.sevFyiText },
  // The size of Home's headline card, so it stays on one line.
  totalTitle: { fontFamily: fonts.heading, fontSize: 28, lineHeight: 32, color: colors.ink, marginTop: 8 },
  totalSub: { fontFamily: fonts.body, fontSize: 14, lineHeight: 20, color: colors.sevFyiText, marginTop: 8 },
  totalButtons: { flexDirection: 'row', gap: 8, marginTop: 16 },
  sectionTitle: { ...sectionHeading, fontFamily: fonts.heading, fontSize: 23, color: colors.ink, },
  recipeScroller: { marginHorizontal: -16, },
  recipeRow: { paddingHorizontal: 16, gap: 12 },
  recipeCard: { width: 152, borderRadius: 22, padding: 12 },
  recipePhoto: {
    width: '100%',
    height: 112,
    borderTopLeftRadius: 66,
    borderTopRightRadius: 66,
    borderBottomLeftRadius: 14,
    borderBottomRightRadius: 14,
    backgroundColor: colors.line,
  },
  recipeTitle: { fontFamily: fonts.heading, fontSize: 17, lineHeight: 20, color: colors.ink, marginTop: 8 },
  recipeTime: { fontFamily: fonts.body, fontSize: 12.5, color: colors.inkSoft, marginTop: 4 },
  emptyCardOwl: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  emptyCard: { backgroundColor: colors.card, borderRadius: 20, padding: 16 },
  emptyText: { fontFamily: fonts.body, fontSize: 14, lineHeight: 20, color: colors.inkSoft },
  listCard: { backgroundColor: colors.card, borderRadius: 20, paddingHorizontal: 12 },
  logButtonRow: { paddingTop: 12, paddingBottom: 16, paddingHorizontal: 4 },
  pickRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12 },
  pickTitle: { fontFamily: fonts.bodyBold, fontSize: 15, color: colors.ink },
  pickSub: { fontFamily: fonts.body, fontSize: 13, color: colors.inkSoft, marginTop: 4 },
  pickRight: { alignItems: 'flex-end' },
  pickWeight: { fontFamily: fonts.bodyBold, fontSize: 15, color: colors.ink },
  pickValue: { fontFamily: fonts.bodyBold, fontSize: 12.5, color: colors.pine, marginTop: 4 },
  noteRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, paddingVertical: 12 },
  noteText: { fontFamily: fonts.body, fontSize: 14, lineHeight: 20, color: colors.ink, marginTop: 4 },
  noteEditInput: {
    fontFamily: fonts.body,
    fontSize: 14,
    lineHeight: 20,
    color: colors.ink,
    backgroundColor: colors.paper,
    borderRadius: 12,
    padding: 12,
    marginTop: 4,
    minHeight: 60,
  },
  noteActions: { flexDirection: 'row', gap: 16, marginTop: 8 },
  noteHead: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: 8 },
  noteDate: { fontFamily: fonts.bodyBold, fontSize: 11.5, color: colors.inkSoft },
  composer: { backgroundColor: colors.card, borderRadius: 20, padding: 16, gap: 12 },
  composerInput: {
    fontFamily: fonts.body,
    fontSize: 15,
    lineHeight: 21,
    color: colors.ink,
    backgroundColor: colors.paper,
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingTop: 12,
    paddingBottom: 12,
    minHeight: 72,
    textAlignVertical: 'top',
  },
  composerCrops: { gap: 8 },
  composerChip: { borderWidth: 1.5, borderColor: colors.line, borderRadius: radius.pill, paddingVertical: 8, paddingHorizontal: 12 },
  composerChipSelected: { backgroundColor: colors.pine, borderColor: colors.pine },
  composerChipText: { fontFamily: fonts.bodyBold, fontSize: 13, color: colors.ink },
  composerChipTextSelected: { fontFamily: fonts.bodyBold, fontSize: 13, color: colors.onPine },
  noteActionText: { fontFamily: fonts.bodyBold, fontSize: 13, color: colors.pine },
  noteActionTextMuted: { fontFamily: fonts.bodyBold, fontSize: 13, color: colors.inkSoft },
  noteActionTextDelete: { fontFamily: fonts.bodyBold, fontSize: 13, color: colors.clay },
  compareCard: { backgroundColor: colors.card, borderRadius: 20, padding: 16, },
  compareHeadRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 8 },
  compareTitle: { fontFamily: fonts.bodyBold, fontSize: 15, color: colors.ink },
  compareBody: { fontFamily: fonts.body, fontSize: 13.5, lineHeight: 19, color: colors.inkSoft },
});
