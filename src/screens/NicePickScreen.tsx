// NicePickScreen.tsx
// Shown right after a new pick is saved (plans/harvest-to-kitchen.md, "Nice
// pick!"): what this pick would cost at the store, the season's total, how
// to keep it, and its star recipe. Share opens the story card; Done goes on
// to the Harvest log, where saving used to land directly.

import React, { useState } from 'react';
import { Image, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { GardenProfile, HarvestEntry } from '../types';
import { colors, fonts, radius, space } from '../theme';
import { cropLabel } from '../cropMeta';
import { formatDollars, pickValue, seasonTotals, storageFor } from '../engines/kitchenEngine';
import { recipeFor } from '../content/recipes';
import { recipePhoto } from '../content/recipePhotos';
import { formatWeightLbs, UnitSystem } from '../utils/units';
import { CropIcon } from '../components/ui';
import { LineIcon } from '../components/icons';
import HarvestShareSheet from '../components/HarvestShareSheet';

export default function NicePickScreen({
  profile,
  entry,
  onDone,
  onOpenRecipe,
  onLogAnother,
}: {
  profile: GardenProfile;
  entry: HarvestEntry;
  onDone: () => void;
  onOpenRecipe: () => void;
  /** People often pick several crops at once: straight back to Log a pick. */
  onLogAnother?: () => void;
}) {
  const [shareOpen, setShareOpen] = useState(false);
  const units: UnitSystem = profile.units ?? 'imperial';
  const value = pickValue(entry);
  const totals = seasonTotals(profile, new Date(entry.dateISO).getFullYear());
  const keep = storageFor(entry.crop);
  const recipe = recipeFor(entry.crop);
  const photo = recipe ? recipePhoto(recipe.crop) : null;
  const what = entry.note || cropLabel(entry.crop);

  return (
    <View style={styles.screen}>
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.hero}>
          <CropIcon crop={entry.crop} size={54} />
          <Text style={styles.title}>Nice pick!</Text>
          <Text style={styles.pickLine}>
            {what}
            {value > 0 ? ` · about ${formatDollars(value)} at the store` : ''}
          </Text>
        </View>

        {totals.dollars > 0 ? (
          <View style={styles.totalCard}>
            <Text style={styles.totalEyebrow}>This season</Text>
            <Text style={styles.totalBig}>You've grown {formatDollars(totals.dollars)} of food</Text>
            <Text style={styles.totalSub}>
              {formatWeightLbs(totals.lbs, units)} picked · what it would cost to buy at the store
            </Text>
          </View>
        ) : null}

        {keep ? (
          <View style={styles.card}>
            <View style={styles.cardHead}>
              <LineIcon name="basket" size={20} color={colors.pine} />
              <Text style={styles.cardTitle}>How to keep it</Text>
            </View>
            <Text style={styles.cardBody}>{keep}</Text>
          </View>
        ) : null}

        {recipe ? (
          <TouchableOpacity
            style={styles.recipeCard}
            onPress={onOpenRecipe}
            accessibilityRole="button"
            accessibilityLabel={`Cook it: ${recipe.title}, ${recipe.time}`}
          >
            {photo ? <Image source={photo} style={styles.recipeThumb} accessibilityIgnoresInvertColors /> : null}
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={styles.recipeEyebrow}>Cook it</Text>
              <Text style={styles.recipeTitle} numberOfLines={3}>
                {recipe.title}
              </Text>
              <Text style={styles.recipeMeta}>
                {recipe.time} · {recipe.serves}
              </Text>
            </View>
            <Text style={styles.chevron}>›</Text>
          </TouchableOpacity>
        ) : null}

        <View style={{ flex: 1, minHeight: space.lg }} />

        {onLogAnother ? (
          <TouchableOpacity style={[styles.secondary, styles.another]} onPress={onLogAnother} accessibilityRole="button">
            <Text style={styles.secondaryText}>Log another pick</Text>
          </TouchableOpacity>
        ) : null}
        <View style={styles.buttons}>
          {totals.dollars > 0 ? (
            <TouchableOpacity style={styles.secondary} onPress={() => setShareOpen(true)} accessibilityRole="button">
              <Text style={styles.secondaryText}>Share</Text>
            </TouchableOpacity>
          ) : null}
          <TouchableOpacity style={styles.primary} onPress={onDone} accessibilityRole="button">
            <Text style={styles.primaryText}>Done</Text>
          </TouchableOpacity>
        </View>
        <Text style={styles.footnote}>
          Store values are estimates from average US grocery prices.
        </Text>
      </ScrollView>
      <HarvestShareSheet profile={profile} visible={shareOpen} onClose={() => setShareOpen(false)} />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.paper },
  content: { flexGrow: 1, paddingHorizontal: space.xl, paddingTop: space.xl, paddingBottom: space.xl, gap: space.md },
  hero: { alignItems: 'center', gap: 6, paddingVertical: space.md },
  title: { fontFamily: fonts.heading, fontSize: 38, lineHeight: 44, color: colors.ink, marginTop: 6 },
  pickLine: { fontFamily: fonts.bodySemiBold, fontSize: 15.5, color: colors.inkSoft, textAlign: 'center' },
  totalCard: { backgroundColor: colors.mustard, borderRadius: 24, padding: 18 },
  totalEyebrow: {
    fontFamily: fonts.bodyBold,
    fontSize: 12,
    letterSpacing: 0.7,
    textTransform: 'uppercase',
    color: colors.sevFyiText,
  },
  totalBig: { fontFamily: fonts.heading, fontSize: 28, lineHeight: 32, color: colors.ink, marginTop: 4 },
  totalSub: { fontFamily: fonts.body, fontSize: 13.5, lineHeight: 19, color: colors.sevFyiText, marginTop: 4 },
  card: { backgroundColor: colors.card, borderRadius: radius.xl, padding: 16 },
  cardHead: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 6 },
  cardTitle: { fontFamily: fonts.heading, fontSize: 20, color: colors.ink },
  cardBody: { fontFamily: fonts.body, fontSize: 14.5, lineHeight: 21, color: colors.ink },
  recipeCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: colors.pea,
    borderRadius: 24,
    padding: 10,
    paddingRight: 14,
  },
  recipeThumb: {
    width: 70,
    height: 82,
    borderTopLeftRadius: 35,
    borderTopRightRadius: 35,
    borderBottomLeftRadius: 14,
    borderBottomRightRadius: 14,
    backgroundColor: colors.line,
  },
  recipeEyebrow: {
    fontFamily: fonts.bodyBold,
    fontSize: 11.5,
    letterSpacing: 0.7,
    textTransform: 'uppercase',
    color: colors.peaInk,
  },
  recipeTitle: { fontFamily: fonts.heading, fontSize: 20, lineHeight: 23, color: colors.ink, marginTop: 2 },
  recipeMeta: { fontFamily: fonts.body, fontSize: 13, color: colors.peaInk, marginTop: 3 },
  chevron: { fontFamily: fonts.body, fontSize: 22, color: colors.ink },
  buttons: { flexDirection: 'row', gap: 10 },
  another: { flex: 0, marginBottom: 10 },
  primary: { flex: 1, backgroundColor: colors.pine, borderRadius: radius.pill, paddingVertical: 15, alignItems: 'center' },
  primaryText: { fontFamily: fonts.bodyBold, fontSize: 15, color: colors.onPine },
  secondary: {
    flex: 1,
    borderWidth: 2,
    borderColor: colors.ink,
    borderRadius: radius.pill,
    paddingVertical: 13,
    alignItems: 'center',
  },
  secondaryText: { fontFamily: fonts.bodyBold, fontSize: 15, color: colors.ink },
  footnote: { fontFamily: fonts.body, fontSize: 11.5, color: colors.inkSoft, textAlign: 'center' },
});
