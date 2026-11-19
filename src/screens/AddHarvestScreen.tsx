// AddHarvestScreen.tsx
// Not in the design handoff — the mockup's "+" button on the Log screen had
// no destination screen designed (form validation was explicitly called out
// as not-yet-designed in the README). Built to match the new screens'
// visual language so it doesn't look like a bolt-on.
//
// Also doubles as the edit form for an already-logged pick (LogScreen's
// "Edit" link): passing `existing` prefills every field and keeps its id
// and date, so editing a pick never moves it to today.

import React, { useState } from 'react';
import { ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { CropKey } from '../engines/scheduleEngine';
import { GardenProfile, HarvestEntry } from '../types';
import { colors, fonts, radius, space } from '../theme';
import { cropLabel } from '../cropMeta';
import { CropIcon } from '../components/ui';
import { formatWeightLbs, parseWeightToLbs, UnitSystem, weightLbsToInput } from '../utils/units';
import { countNote, CountInput, estimateLbs, formatDollars, measureFor, pickValue, SCOOP_LABEL } from '../engines/kitchenEngine';
import { Scoop } from '../content/kitchen';

export interface AddHarvestScreenProps {
  profile: GardenProfile;
  existing?: HarvestEntry;
  onCancel: () => void;
  onSave: (entry: HarvestEntry) => void;
}

export default function AddHarvestScreen({ profile, existing, onCancel, onSave }: AddHarvestScreenProps) {
  const units: UnitSystem = profile.units ?? 'imperial';
  const crops = profile.crops.filter((c): c is CropKey => c !== 'other');
  // A pick logged for a crop that's since been removed from the garden
  // still needs its own pill, or editing it would silently switch crops.
  if (existing && existing.crop !== 'other' && !crops.includes(existing.crop)) crops.unshift(existing.crop);
  const [crop, setCrop] = useState<CropKey | null>(existing?.crop ?? crops[0] ?? null);
  const [weightText, setWeightText] = useState(existing ? weightLbsToInput(existing.weightLbs, units) : '');
  const [note, setNote] = useState(existing?.note ?? '');
  const [isFinalHarvest, setIsFinalHarvest] = useState(existing?.isFinalHarvest ?? false);

  // Most beginners don't own a kitchen scale, so a new pick is logged by
  // count ("4 cucumbers") or by the handful, turned into an estimated
  // weight. Editing an existing pick keeps the exact weight it was saved
  // with, so it opens on weight.
  const measure = crop ? measureFor(crop) : null;
  const [mode, setMode] = useState<'count' | 'weight'>(existing ? 'weight' : 'count');
  const useCount = mode === 'count' && !!measure;
  const [countText, setCountText] = useState('');
  const [scoop, setScoop] = useState<Scoop | null>(null);
  const countInput: CountInput | null = !measure
    ? null
    : measure.kind === 'each'
      ? parseInt(countText, 10) > 0
        ? { count: parseInt(countText, 10) }
        : null
      : scoop
        ? { scoop }
        : null;
  const estimate = useCount && crop && countInput ? estimateLbs(crop, countInput) : null;

  const weight = parseFloat(weightText);
  const weightLbs = useCount ? estimate : !Number.isNaN(weight) && weight > 0 ? parseWeightToLbs(weight, units) : null;
  const canSave = !!crop && weightLbs != null && weightLbs > 0;

  function save() {
    if (!crop || !canSave || weightLbs == null) return;
    onSave({
      id: existing?.id ?? `${Date.now()}`,
      crop,
      weightLbs,
      note: note.trim() || (useCount && countInput ? countNote(crop, countInput) : ''),
      dateISO: existing?.dateISO ?? new Date().toISOString(),
      isFinalHarvest,
    });
  }

  return (
    <View style={styles.screen}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <TouchableOpacity onPress={onCancel} accessibilityRole="button">
          <Text style={styles.back}>‹ Back to harvest</Text>
        </TouchableOpacity>

        <Text style={styles.title}>{existing ? 'Edit pick' : 'Log a pick'}</Text>

        <Text style={styles.fieldLabel}>Crop</Text>
        <View style={styles.pillRow}>
          {crops.map((c) => (
            <TouchableOpacity
              key={c}
              style={[styles.pill, crop === c && styles.pillSelected]}
              onPress={() => setCrop(c)}
              accessibilityRole="radio"
              accessibilityState={{ selected: crop === c }}
            >
              <CropIcon crop={c} size={14} />
              <Text style={crop === c ? styles.pillTextSelected : styles.pillText}>
                {cropLabel(c)}
              </Text>
            </TouchableOpacity>
          ))}
        </View>

        <Text style={styles.fieldLabel}>How much?</Text>
        {measure ? (
          <View style={[styles.pillRow, { marginBottom: space.sm }]}>
            {(['count', 'weight'] as const).map((m) => (
              <TouchableOpacity
                key={m}
                style={[styles.pill, mode === m && styles.pillSelected]}
                onPress={() => setMode(m)}
                accessibilityRole="radio"
                accessibilityState={{ selected: mode === m }}
              >
                <Text style={mode === m ? styles.pillTextSelected : styles.pillText}>
                  {m === 'count' ? (measure.kind === 'each' ? 'Count them' : 'By the handful') : 'I weighed it'}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
        ) : null}

        {useCount && measure?.kind === 'each' ? (
          <View style={styles.countRow}>
            <TextInput
              style={[styles.input, styles.countInput]}
              value={countText}
              onChangeText={(t) => setCountText(t.replace(/[^0-9]/g, ''))}
              placeholder="0"
              placeholderTextColor={colors.inkSoft}
              keyboardType="number-pad"
              accessibilityLabel={`How many ${measure.many}`}
            />
            <Text style={styles.countUnit}>{parseInt(countText, 10) === 1 ? measure.one : measure.many}</Text>
          </View>
        ) : useCount && measure?.kind === 'scoop' ? (
          <View style={styles.pillRow}>
            {(['handful', 'bowl', 'bigBowl'] as Scoop[]).map((sc) => (
              <TouchableOpacity
                key={sc}
                style={[styles.pill, scoop === sc && styles.pillSelected]}
                onPress={() => setScoop(sc)}
                accessibilityRole="radio"
                accessibilityState={{ selected: scoop === sc }}
              >
                <Text style={scoop === sc ? styles.pillTextSelected : styles.pillText}>{SCOOP_LABEL[sc]}</Text>
              </TouchableOpacity>
            ))}
          </View>
        ) : (
          <TextInput
            style={styles.input}
            value={weightText}
            onChangeText={setWeightText}
            placeholder={`0 ${units === 'imperial' ? 'lbs' : 'kg'}`}
            placeholderTextColor={colors.inkSoft}
            keyboardType="decimal-pad"
            accessibilityLabel={units === 'imperial' ? 'Weight in pounds' : 'Weight in kilograms'}
          />
        )}
        {crop && weightLbs != null && weightLbs > 0 ? (
          <Text style={styles.estimate}>
            {useCount ? `About ${formatWeightLbs(weightLbs, units)} · ` : ''}about {formatDollars(pickValue({ crop, weightLbs }))} at the store
          </Text>
        ) : null}

        <Text style={styles.fieldLabel}>Note (optional)</Text>
        <TextInput
          style={styles.input}
          value={note}
          onChangeText={setNote}
          placeholder={useCount ? 'Anything to remember?' : 'e.g. 4 cucumbers'}
          placeholderTextColor={colors.inkSoft}
          accessibilityLabel="Note"
        />

        <TouchableOpacity
          style={styles.finalHarvestRow}
          onPress={() => setIsFinalHarvest((v) => !v)}
          accessibilityRole="checkbox"
          accessibilityState={{ checked: isFinalHarvest }}
        >
          <View style={[styles.checkbox, isFinalHarvest && styles.checkboxChecked]}>
            {isFinalHarvest ? <Text style={styles.checkboxMark}>✓</Text> : null}
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.finalHarvestTitle}>Final harvest of the season</Text>
            <Text style={styles.finalHarvestSub}>
              We'll remind you to collect seeds for next year a few weeks from now.
            </Text>
          </View>
        </TouchableOpacity>

        <View style={styles.spacer} />

        <TouchableOpacity
          style={[styles.saveButton, !canSave && styles.saveButtonDisabled]}
          onPress={save}
          disabled={!canSave}
          accessibilityRole="button"
          accessibilityState={{ disabled: !canSave }}
        >
          <Text style={styles.saveButtonText}>{existing ? 'Save changes' : 'Save pick'}</Text>
        </TouchableOpacity>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.paper },
  content: {
    flexGrow: 1,
    paddingHorizontal: space.xl,
    paddingTop: space.md,
    paddingBottom: space.xl,
  },
  back: { fontFamily: fonts.body, fontSize: 13, color: colors.inkSoft, marginBottom: space.md },
  title: {
    fontFamily: fonts.heading,
    fontSize: 24,
    lineHeight: 26,
    color: colors.pine,
    marginBottom: space.lg,
  },
  fieldLabel: {
    fontFamily: fonts.bodySemiBold,
    fontSize: 11,
    letterSpacing: 0.5,
    textTransform: 'uppercase',
    color: colors.inkSoft,
    marginBottom: space.sm,
    marginTop: space.md,
  },
  pillRow: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: colors.card,
    borderWidth: 1.5,
    borderColor: colors.line,
    borderRadius: radius.pill,
    paddingVertical: 8,
    paddingHorizontal: 14,
  },
  pillSelected: { backgroundColor: colors.pine, borderColor: colors.pine },
  pillText: { fontFamily: fonts.bodySemiBold, fontSize: 13, color: colors.ink },
  pillTextSelected: { fontFamily: fonts.bodySemiBold, fontSize: 13, color: colors.onPine },
  input: {
    backgroundColor: colors.card,
    borderWidth: 1.5,
    borderColor: colors.line,
    borderRadius: radius.md,
    paddingVertical: 12,
    paddingHorizontal: space.md,
    fontFamily: fonts.body,
    fontSize: 14,
    color: colors.ink,
  },
  finalHarvestRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    backgroundColor: colors.card,
    borderWidth: 1.5,
    borderColor: colors.line,
    borderRadius: radius.md,
    padding: space.md,
    marginTop: space.lg,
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
  finalHarvestTitle: { fontFamily: fonts.bodyBold, fontSize: 13.5, color: colors.ink },
  finalHarvestSub: { fontFamily: fonts.body, fontSize: 11.5, lineHeight: 16, color: colors.inkSoft, marginTop: 2 },
  spacer: { flex: 1, minHeight: space.xxl },
  saveButton: {
    backgroundColor: colors.pine,
    borderRadius: radius.xl,
    padding: space.lg,
    alignItems: 'center',
  },
  saveButtonDisabled: { backgroundColor: colors.disabled },
  saveButtonText: { fontFamily: fonts.bodyBold, fontSize: 15, color: colors.onPine },
  countRow: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  countInput: { width: 96, fontSize: 18, textAlign: 'center' },
  countUnit: { fontFamily: fonts.bodySemiBold, fontSize: 16, color: colors.ink },
  estimate: { fontFamily: fonts.body, fontSize: 13, color: colors.inkSoft, marginTop: space.sm },
});
