// SoilGuideScreen.tsx
// "Soil 101", the companion to Seed starting 101 (TestFlight note
// 2026-12-03: poor, hungry soil is a big reason crops struggle). Same
// shape: what you need, then short steps, written for someone who has
// never built a bed. Opened from Home's "Get your soil ready" card before
// spring planting, and from My Garden.
//
// Buy links are tagged Amazon searches (see affiliate.ts) until specific
// products are chosen, with Amazon's required disclosure under the list.

import React, { useRef } from 'react';
import { Linking, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { colors, fonts, radius, space, page, sectionHeading } from '../theme';
import { AFFILIATE_DISCLOSURE, amazonUrl } from '../affiliate';
import { IconCircle, ScreenHeader } from '../components/ui';
import { IconName, LineIcon } from '../components/icons';

const SUPPLIES: { icon: IconName; title: string; why: string; query: string; asin?: string }[] = [
  {
    icon: 'shovel',
    title: 'Compost',
    why: 'The best thing you can add to any soil. It feeds plants slowly, helps sandy soil hold water and helps clay drain.',
    query: 'organic compost for vegetable garden',
    asin: 'B0F2ZKN619', // Back to the Roots organic compost
  },
  {
    icon: 'pot',
    title: 'Raised bed soil',
    why: 'Only if you are filling a new raised bed. Bagged raised bed mix, or about 60% topsoil and 40% compost.',
    query: 'raised bed soil for vegetables',
    asin: 'B08FBM56FH', // Espoma raised bed mix
  },
  {
    icon: 'flask',
    title: 'Soil test kit',
    why: "Tells you your soil's pH and what it's missing, so you add only what it needs.",
    query: 'soil test kit ph nitrogen phosphorus potassium',
    asin: 'B084TSNR79', // MySoil test kit
  },
  {
    icon: 'leaf',
    title: 'Organic all-purpose fertilizer',
    why: 'A balanced, slow-release feed to mix in before planting.',
    query: 'organic all purpose granular fertilizer for vegetables',
    asin: 'B0034LPWVY', // Jobe's Organics granular all purpose
  },
  {
    icon: 'mulch',
    title: 'Mulch',
    why: 'Straw or shredded leaves on top hold in moisture, keep weeds down and feed the soil as they break down.',
    query: 'straw mulch for vegetable garden',
    asin: 'B0CMJT15KN', // HealthiStraw GardenStraw
  },
];

const STEPS = [
  {
    title: 'Get to know your soil',
    body:
      "Squeeze a handful of damp soil. Gritty and falls apart: sandy, which drains fast and loses nutrients. Sticky and holds its shape: clay, which stays wet and packs down. Crumbly, like chocolate cake: loam, the one everyone wants. Whatever you have, the fix is the same: compost.",
  },
  {
    title: 'Test it once',
    body:
      'A soil test shows the pH and what is missing. Most vegetables like a pH of 6.0 to 7.0; blueberries want 4.5 to 5.5. A home kit works, and your local extension office will test it for a small fee. Then test again every few years.',
  },
  {
    title: 'Add compost',
    body:
      'For a new bed, spread 2 to 3 inches of compost and mix it into the top 6 to 8 inches. After that, add an inch or two on top each spring and fall. Worms and roots do the mixing for you.',
  },
  {
    title: 'Feed before you plant',
    body:
      'Mix a balanced organic fertilizer into the top few inches, following the amount on the bag. Tomatoes, squash, corn and cabbage-family crops use the most. Through the season, GardenWise reminds you when each crop needs feeding again.',
  },
  {
    title: "Don't step on it",
    body:
      "Walking on beds squeezes out the air roots need. Keep beds narrow enough to reach the middle, about 4 feet across, and stay on the paths. Don't dig soil that's wet, either: wait until a handful crumbles.",
  },
  {
    title: 'Keep it covered',
    body:
      'Bare soil crusts over, washes away and grows weeds. Keep 2 to 3 inches of mulch around your plants, and in fall cover empty beds with leaves or straw. By spring it has turned into food for the soil.',
  },
];

// Each one fits on a single line, down to the smallest iPhone.
const SIGNS: { icon: IconName; text: string }[] = [
  { icon: 'leaf', text: 'Pale or yellow lower leaves' },
  { icon: 'slow', text: 'Plants that stay small' },
  { icon: 'drop', text: 'Water that puddles for hours' },
  { icon: 'can', text: 'Water that runs straight through' },
  { icon: 'rain', text: 'A hard crust after rain' },
];

export interface SoilGuideScreenProps {
  onBack: () => void;
  backLabel?: string;
  /** Where to open: the supply list (top, default) or the steps. */
  startAt?: 'kit' | 'steps';
}

export default function SoilGuideScreen({ onBack, backLabel = 'Back', startAt = 'kit' }: SoilGuideScreenProps) {
  const scrollRef = useRef<ScrollView>(null);
  return (
    <ScrollView ref={scrollRef} style={styles.screen} contentContainerStyle={styles.content}>
      <ScreenHeader
        onBack={onBack}
        beforeSection
        backLabel={backLabel}
        eyebrow="Soil building 101"
        title="Build healthy soil"
        sub="When plants struggle, the soil is often the reason. Good soil isn't luck: it's compost, a little food and keeping it covered. Here's how."
      />

      <Text style={styles.sectionLabel}>What you need</Text>
      <View style={styles.card}>
        {SUPPLIES.map((s, i) => (
          <View key={s.title} style={[styles.supplyRow, i > 0 && styles.supplyRowBorder]}>
            <IconCircle name={s.icon} size={42} />
            <View style={{ flex: 1 }}>
              <Text style={styles.supplyTitle}>{s.title}</Text>
              <Text style={styles.supplyWhy}>{s.why}</Text>
            </View>
            <TouchableOpacity
              onPress={() => Linking.openURL(amazonUrl(s))}
              style={styles.buyPill}
              accessibilityRole="button"
              accessibilityLabel={`Buy ${s.title} on Amazon`}
            >
              <Text style={styles.buyText}>Buy</Text>
            </TouchableOpacity>
          </View>
        ))}
      </View>
      <Text style={styles.disclosure}>{AFFILIATE_DISCLOSURE}</Text>

      <Text
        style={styles.sectionLabel}
        onLayout={(e) => {
          if (startAt === 'steps') scrollRef.current?.scrollTo({ y: e.nativeEvent.layout.y - 12, animated: false });
        }}
      >
        How to do it
      </Text>
      <View style={{ gap: space.md }}>
        {STEPS.map((step, i) => (
          <View key={step.title} style={styles.stepCard}>
            <View style={styles.stepNumber}>
              <Text style={styles.stepNumberText}>{i + 1}</Text>
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.stepTitle}>{step.title}</Text>
              <Text style={styles.stepBody}>{step.body}</Text>
            </View>
          </View>
        ))}
      </View>

      <Text style={styles.sectionLabel}>Signs your soil needs help</Text>
      <View style={styles.signsCard}>
        {SIGNS.map((sign) => (
          <View key={sign.text} style={styles.signRow}>
            <LineIcon name={sign.icon} size={20} color={colors.ink} />
            <Text style={styles.signLine} numberOfLines={1} adjustsFontSizeToFit>
              {sign.text}
            </Text>
          </View>
        ))}
        <Text style={styles.signFix}>Start with compost and mulch. Most soil turns around within a season or two.</Text>
      </View>

      <Text style={styles.footnote}>
        Growing in pots? Use potting mix, not garden soil, and feed a little more often, since watering washes nutrients out.
      </Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  disclosure: { marginTop: -space.xs, fontFamily: fonts.body, fontSize: 12, lineHeight: 17, color: colors.inkSoft, },
  screen: { flex: 1, backgroundColor: colors.paper },
  content: { ...page },
  sectionLabel: {
    ...sectionHeading,
    fontFamily: fonts.bodyBold,
    fontSize: 12,
    letterSpacing: 0.7,
    textTransform: 'uppercase',
    color: colors.inkSoft,
  },
  card: { backgroundColor: colors.card, borderRadius: 20, paddingHorizontal: 16 },
  supplyRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12 },
  supplyRowBorder: { borderTopWidth: 1, borderTopColor: colors.line },
  supplyTitle: { fontFamily: fonts.bodyBold, fontSize: 15, color: colors.ink },
  supplyWhy: { fontFamily: fonts.body, fontSize: 13, lineHeight: 18, color: colors.inkSoft, marginTop: 4 },
  buyPill: { borderWidth: 2, borderColor: colors.clay, borderRadius: radius.pill, paddingVertical: 4, paddingHorizontal: 12 },
  buyText: { fontFamily: fonts.bodyBold, fontSize: 13, color: colors.clay },
  stepCard: { flexDirection: 'row', gap: 12, backgroundColor: colors.card, borderRadius: 20, padding: 16 },
  stepNumber: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: colors.pine,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepNumberText: { fontFamily: fonts.bodyBold, fontSize: 14, color: colors.onPine },
  stepTitle: { fontFamily: fonts.heading, fontSize: 20, lineHeight: 24, color: colors.ink, marginBottom: 4 },
  stepBody: { fontFamily: fonts.body, fontSize: 14, lineHeight: 20, color: colors.inkSoft },
  signsCard: { backgroundColor: colors.mustard, borderRadius: 20, padding: 16, gap: 8 },
  signRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  signLine: { flex: 1, fontFamily: fonts.bodyMedium, fontSize: 15, lineHeight: 20, color: colors.ink },
  signFix: { fontFamily: fonts.body, fontSize: 14, lineHeight: 20, color: colors.ink, marginTop: 8 },
  footnote: {
    marginTop: space.md,
    fontFamily: fonts.body,
    fontSize: 13,
    lineHeight: 19,
    color: colors.inkSoft,
    textAlign: 'center',
  },
});
