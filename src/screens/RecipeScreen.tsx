// RecipeScreen.tsx
// A crop's star recipe: the finished-dish photo, what you'll need (with the
// garden's own ingredient marked), the steps, and how to keep the crop.
// Opened from the "Cook from your garden" card on Home and from a crop's
// page. Read-only; nothing here changes the garden.

import React from 'react';
import { Image, ScrollView, StyleSheet, Text, TouchableOpacity, useWindowDimensions, View } from 'react-native';
import { Recipe } from '../content/recipes';
import { ingredientCrop } from '../engines/recipeEngine';
import { recipePhoto } from '../content/recipePhotos';
import { cropLabel } from '../cropMeta';
import { colors, fonts, radius, space } from '../theme';
import { CropIcon, TabBar, TabKey } from '../components/ui';
import { LineIcon } from '../components/icons';

export default function RecipeScreen({
  recipe,
  backLabel = 'Back',
  onBack,
  activeTab = 'home',
  onTabPress,
}: {
  recipe: Recipe;
  backLabel?: string;
  onBack: () => void;
  activeTab?: TabKey;
  onTabPress?: (tab: TabKey) => void;
}) {
  const photo = recipePhoto(recipe.crop);
  // Sized from the screen width: a bundled photo's own pixel size would
  // otherwise win over a percentage width.
  const { width } = useWindowDimensions();
  const heroWidth = width - space.xl * 2;
  // What you grow gets its own section, with its photo; the rest is pantry.
  const fromGarden = recipe.ingredients.filter((i) => i.from);
  const pantry = recipe.ingredients.filter((i) => !i.from);
  return (
    <View style={styles.screen}>
      <ScrollView style={styles.scroll} contentContainerStyle={styles.content}>
        <TouchableOpacity onPress={onBack} accessibilityRole="button" style={styles.topRow} hitSlop={10}>
          <Text style={styles.back}>‹ {backLabel}</Text>
        </TouchableOpacity>

        {photo ? (
          <Image source={photo} style={[styles.hero, { width: heroWidth, height: Math.round(heroWidth * 0.75) }]} accessibilityLabel={recipe.title} accessibilityIgnoresInvertColors />
        ) : null}

        <View style={{ gap: 6 }}>
          <Text style={styles.eyebrow}>Cook from your garden · {cropLabel(recipe.crop)}</Text>
          <Text style={styles.title}>{recipe.title}</Text>
          <View style={styles.metaRow}>
            <View style={[styles.metaPill, { backgroundColor: colors.mustard }]}>
              <Text style={styles.metaText}>{recipe.time}</Text>
            </View>
            <View style={[styles.metaPill, { backgroundColor: colors.pea }]}>
              <Text style={styles.metaText}>{recipe.serves}</Text>
            </View>
          </View>
        </View>

        {recipe.intro.map((p) => (
          <Text key={p} style={styles.intro}>
            {p}
          </Text>
        ))}

        {fromGarden.length > 0 ? (
          <View style={styles.gardenCard}>
            <Text style={styles.gardenEyebrow}>From your garden</Text>
            {fromGarden.map((i, idx) => (
              <View key={`${idx}-${i.text}`} style={[styles.gardenRow, idx > 0 && styles.gardenBorder]}>
                <CropIcon crop={ingredientCrop(i.text, recipe.crop)} size={34} />
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={styles.gardenText}>{i.text}</Text>
                  {i.from === 'tree' ? <Text style={styles.gardenSub}>From your tree</Text> : null}
                </View>
              </View>
            ))}
          </View>
        ) : null}

        {pantry.length > 0 ? (
          <View style={styles.card}>
            <Text style={styles.cardTitle}>{fromGarden.length > 0 ? 'And from the kitchen' : "You'll need"}</Text>
            {pantry.map((i, idx) => (
              <View key={`${idx}-${i.text}`} style={[styles.ingredientRow, idx > 0 && styles.rowBorder]}>
                <View style={styles.bullet} />
                <Text style={styles.ingredientText}>{i.text}</Text>
              </View>
            ))}
          </View>
        ) : null}

        <View style={styles.card}>
          <Text style={styles.cardTitle}>Make it</Text>
          {recipe.steps.map((s, idx) => (
            <View key={`${idx}-${s.slice(0, 20)}`} style={styles.stepRow}>
              <View style={styles.stepNum}>
                <Text style={styles.stepNumText}>{idx + 1}</Text>
              </View>
              <Text style={styles.stepText}>{s}</Text>
            </View>
          ))}
        </View>

        <View style={[styles.card, styles.keepCard]}>
          <View style={styles.keepHead}>
            <LineIcon name="basket" size={20} color={colors.peaInk} />
            <Text style={[styles.cardTitle, { color: colors.peaInk, marginBottom: 0 }]}>Keep it</Text>
          </View>
          <Text style={styles.keepText}>{recipe.keep}</Text>
        </View>
      </ScrollView>
      <TabBar active={activeTab} onPress={onTabPress} />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.paper },
  scroll: { flex: 1 },
  content: { paddingHorizontal: space.xl, paddingTop: space.md, paddingBottom: space.xxl, gap: space.lg },
  topRow: { minHeight: 20, justifyContent: 'center', alignSelf: 'flex-start' },
  back: { fontFamily: fonts.bodySemiBold, fontSize: 14, color: colors.pine },
  hero: { borderRadius: 26, backgroundColor: colors.line },
  eyebrow: {
    fontFamily: fonts.bodyBold,
    fontSize: 11.5,
    letterSpacing: 0.7,
    textTransform: 'uppercase',
    color: colors.pine,
  },
  title: { fontFamily: fonts.heading, fontSize: 32, lineHeight: 36, color: colors.ink },
  metaRow: { flexDirection: 'row', gap: 8, flexWrap: 'wrap', marginTop: 4 },
  metaPill: { borderRadius: radius.pill, paddingVertical: 5, paddingHorizontal: 12 },
  metaText: { fontFamily: fonts.bodyBold, fontSize: 13, color: colors.ink },
  intro: { fontFamily: fonts.body, fontSize: 15.5, lineHeight: 23, color: colors.ink },
  card: { backgroundColor: colors.card, borderRadius: radius.xl, padding: 16 },
  cardTitle: { fontFamily: fonts.heading, fontSize: 22, color: colors.ink, marginBottom: 8 },
  ingredientRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 9 },
  rowBorder: { borderTopWidth: 1, borderTopColor: colors.line },
  bullet: { width: 6, height: 6, borderRadius: 3, backgroundColor: colors.pine },
  ingredientText: { flex: 1, fontFamily: fonts.body, fontSize: 15, lineHeight: 21, color: colors.ink },
  gardenCard: { backgroundColor: colors.pine, borderRadius: 24, paddingHorizontal: 16, paddingTop: 16, paddingBottom: 8 },
  gardenEyebrow: {
    fontFamily: fonts.bodyBold,
    fontSize: 12.5,
    letterSpacing: 0.7,
    textTransform: 'uppercase',
    color: colors.mustard,
    marginBottom: 6,
  },
  gardenRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10 },
  gardenBorder: { borderTopWidth: 1, borderTopColor: 'rgba(246,235,221,0.18)' },
  gardenText: { fontFamily: fonts.heading, fontSize: 20, lineHeight: 24, color: colors.onPine },
  gardenSub: { fontFamily: fonts.body, fontSize: 12.5, color: colors.pineFoot, marginTop: 1 },
  stepRow: { flexDirection: 'row', gap: 12, paddingVertical: 8, alignItems: 'flex-start' },
  stepNum: {
    width: 26,
    height: 26,
    borderRadius: 20,
    backgroundColor: colors.pine,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 1,
  },
  stepNumText: { fontFamily: fonts.bodyBold, fontSize: 13, color: colors.onPine },
  stepText: { flex: 1, fontFamily: fonts.body, fontSize: 15, lineHeight: 22, color: colors.ink },
  keepCard: { backgroundColor: colors.pea },
  keepHead: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 6 },
  keepText: { fontFamily: fonts.body, fontSize: 14.5, lineHeight: 21, color: colors.peaInk },
});
