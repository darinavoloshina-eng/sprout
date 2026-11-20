import React, { useState } from 'react';
import { Linking, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { causeProduct, triageTree, TriageCause } from '../engines/triageEngine';
import { amazonUrl, COMMISSION_NOTE } from '../affiliate';
import { GardenProfile } from '../types';
import { colors, fonts, radius, space } from '../theme';
import { cropLabel } from '../cropMeta';
import { OptionRow, PillButton, ScreenHeader } from '../components/ui';

type Step = 'crop' | 'symptom' | 'q1' | 'q2' | 'result';

export default function TriageScreen({
  profile,
  onDone,
  initialCrop,
  backLabel = 'Back to my garden',
}: {
  profile: GardenProfile;
  onDone: () => void;
  /** Opened from a plant's own page: skip "Which plant?" and start at its
   * symptoms. Back from there returns to that page rather than to the
   * plant picker it never showed. */
  initialCrop?: string;
  backLabel?: string;
}) {
  const [step, setStep] = useState<Step>(initialCrop ? 'symptom' : 'crop');
  const [crop, setCrop] = useState<string | null>(initialCrop ?? null);
  const [symptom, setSymptom] = useState<string | null>(null);
  const [q1, setQ1] = useState<string | null>(null);
  const [results, setResults] = useState<TriageCause[]>([]);
  const [resultIdx, setResultIdx] = useState(0);

  const crops = profile.crops.length
    ? profile.crops
    : ['tomatoes', 'cucumbers', 'lettuce', 'carrots'];

  function goBack() {
    if (step === 'crop') onDone();
    else if (step === 'symptom') {
      if (initialCrop) onDone();
      else setStep('crop');
    }
    else if (step === 'q1') setStep('symptom');
    else if (step === 'q2') setStep('q1');
    else setStep('q2');
  }

  const current = symptom ? triageTree[symptom] : null;
  const cause = results[resultIdx];

  return (
    <ScrollView style={styles.scroll} contentContainerStyle={styles.container}>
      <ScreenHeader
        onBack={goBack}
        backLabel={step === 'crop' || (step === 'symptom' && initialCrop) ? backLabel : 'Back'}
        eyebrow={crop && step !== 'crop' ? `Plant check · ${cropLabel(crop)}` : 'Plant check'}
        title={
          step === 'crop'
            ? 'Which plant?'
            : step === 'symptom'
            ? 'What are you seeing?'
            : step === 'q1' && current
            ? current.q1.text
            : step === 'q2' && current
            ? current.q2.text
            : 'Likely cause'
        }
        sub={step === 'crop' ? "Pick the one that's having trouble." : step === 'symptom' ? 'Pick the closest match.' : undefined}
      />

      {step === 'crop' && (
        <>
          {crops.map((c) => (
            <OptionRow
              key={c}
              crop={c}
              label={cropLabel(c)}
              onPress={() => {
                setCrop(c);
                setStep('symptom');
              }}
            />
          ))}
        </>
      )}

      {step === 'symptom' && (
        <>
          {Object.entries(triageTree).map(([key, s]) => (
            <OptionRow
              key={key}
              icon={s.icon}
              label={s.label}
              onPress={() => {
                setSymptom(key);
                setStep('q1');
              }}
            />
          ))}
        </>
      )}

      {step === 'q1' && current && (
        <>
          {current.q1.options.map((o) => (
            <OptionRow
              key={o.key}
              label={o.label}
              onPress={() => {
                setQ1(o.key);
                setStep('q2');
              }}
            />
          ))}
        </>
      )}

      {step === 'q2' && current && q1 && (
        <>
          {current.q2.options.map((o) => (
            <OptionRow
              key={o.key}
              label={o.label}
              onPress={() => {
                setResults(current.resolve({ q1, q2: o.key }));
                setResultIdx(0);
                setStep('result');
              }}
            />
          ))}
        </>
      )}

      {step === 'result' && cause && (
        <>
          <View style={styles.resultCard}>
            <Text
              style={[
                styles.confidence,
                cause.confidence === 'Likely' ? styles.confidenceLikely : styles.confidencePossible,
              ]}
            >
              {cause.confidence}
            </Text>
            <Text style={[styles.risk, cause.risk === 'low' ? styles.riskLow : styles.riskSoon]}>
              {cause.risk === 'low' ? 'Low risk · keep an eye on it' : 'Worth addressing soon'}
            </Text>
            <Text style={styles.resultTitle}>{cause.title}</Text>
            <Text style={styles.resultExplain}>{cause.explain}</Text>
            <View style={styles.resultAction}>
              <Text style={styles.resultActionText}>
                <Text style={styles.bold}>Try this: </Text>
                {cause.action}
              </Text>
            </View>
            {causeProduct(cause) ? (
              <View style={styles.buyRow}>
                <TouchableOpacity
                  style={styles.buyPill}
                  onPress={() => Linking.openURL(amazonUrl(causeProduct(cause)!))}
                  accessibilityRole="button"
                  accessibilityLabel={`Buy ${causeProduct(cause)!.label} on Amazon`}
                >
                  <Text style={styles.buyText}>Buy {causeProduct(cause)!.label} →</Text>
                </TouchableOpacity>
              </View>
            ) : null}
            {causeProduct(cause) ? <Text style={styles.affiliateNote}>{COMMISSION_NOTE}</Text> : null}
            {resultIdx < results.length - 1 && (
              <TouchableOpacity onPress={() => setResultIdx(resultIdx + 1)} accessibilityRole="button">
                <Text style={styles.other}>Not quite? See another possibility</Text>
              </TouchableOpacity>
            )}
          </View>
          <PillButton label="Done" onPress={onDone} />
        </>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  buyRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: space.md },
  buyPill: { borderWidth: 2, borderColor: colors.clay, borderRadius: radius.pill, paddingVertical: 7, paddingHorizontal: 14 },
  buyText: { fontFamily: fonts.bodyBold, fontSize: 13, color: colors.clay },
  affiliateNote: { fontFamily: fonts.body, fontSize: 11, color: colors.inkSoft, marginTop: 8 },
  scroll: { flex: 1, backgroundColor: colors.paper },
  container: { padding: space.xl, paddingBottom: 60 },
  resultCard: {
    backgroundColor: colors.card,
    borderRadius: 24,
    padding: space.xl,
    marginBottom: space.lg,
  },
  confidence: {
    fontFamily: fonts.bodyBold,
    fontSize: 12,
    alignSelf: 'flex-start',
    paddingVertical: 5,
    paddingHorizontal: 12,
    borderRadius: radius.pill,
    overflow: 'hidden',
    marginBottom: space.sm,
  },
  confidenceLikely: { backgroundColor: colors.pine, color: colors.onPine },
  confidencePossible: { backgroundColor: colors.mustard, color: colors.ink },
  risk: { fontFamily: fonts.bodyBold, fontSize: 13, marginBottom: 6 },
  riskLow: { color: colors.pine },
  riskSoon: { color: colors.clay },
  resultTitle: { fontFamily: fonts.heading, fontSize: 26, lineHeight: 30, color: colors.ink, marginBottom: space.sm },
  resultExplain: { fontFamily: fonts.body, fontSize: 15, marginBottom: space.md, lineHeight: 22, color: colors.ink },
  resultAction: { backgroundColor: colors.pea, borderRadius: 18, padding: 14 },
  resultActionText: { fontFamily: fonts.body, fontSize: 14.5, color: colors.peaInk, lineHeight: 21 },
  bold: { fontFamily: fonts.bodyBold, color: colors.ink },
  other: {
    fontFamily: fonts.bodyBold,
    color: colors.pine,
    marginTop: space.lg,
    textDecorationLine: 'underline',
    fontSize: 14,
  },
});
