// HarvestShareSheet.tsx
// The share card (plans/harvest-to-kitchen.md, "Share card"): the season's
// store value, pounds, top three crops, "Grown with GardenWise" and
// gardenwise.io, sized for an Instagram story (1080 x 1920). Shown as a
// preview first so people see exactly what they're posting, then captured
// with react-native-view-shot and handed to the share sheet with the App
// Store link. Falls back to text alone if the picture can't be made.

import React, { useRef } from 'react';
import { Modal, Share, StyleSheet, Text, TouchableOpacity, useWindowDimensions, View } from 'react-native';
import { captureRef } from 'react-native-view-shot';
import { GardenProfile } from '../types';
import { colors, fonts, radius } from '../theme';
import { seasonTotals, formatDollars } from '../engines/kitchenEngine';
import { formatWeightLbs, UnitSystem } from '../utils/units';
import { cropLabel } from '../cropMeta';
import { CropIcon } from './ui';
import { OwlMark } from './OwlMark';
import { APP_STORE_URL } from '../appLinks';

export function shareMessage(profile: GardenProfile, year: number): string {
  const t = seasonTotals(profile, year);
  const lead =
    t.dollars > 0
      ? `I've grown ${formatDollars(t.dollars)} of food in my garden this year with GardenWise.`
      : 'Growing my own food with GardenWise.';
  return `${lead} Grow your own food: ${APP_STORE_URL}`;
}

export default function HarvestShareSheet({
  profile,
  visible,
  onClose,
}: {
  profile: GardenProfile;
  visible: boolean;
  onClose: () => void;
}) {
  const ref = useRef<View>(null);
  const { width, height } = useWindowDimensions();
  const year = new Date().getFullYear();
  const totals = seasonTotals(profile, year);
  const units: UnitSystem = profile.units ?? 'imperial';
  // A 9:16 card that fits on screen with room for the buttons.
  const cardH = Math.min(height - 230, ((width - 64) * 16) / 9);
  const cardW = (cardH * 9) / 16;
  const s = cardW / 360; // design scale (the card is drawn at 360 x 640)

  async function share() {
    const message = shareMessage(profile, year);
    let uri: string | null = null;
    try {
      uri = await captureRef(ref, { format: 'png', quality: 1, result: 'tmpfile', width: 1080, height: 1920 });
    } catch {
      uri = null;
    }
    try {
      await Share.share(uri ? { url: uri, message } : { message });
    } catch {
      // The share sheet didn't open; nothing more to do.
    }
  }

  const top = totals.topCrops.slice(0, 3);

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View ref={ref} collapsable={false} style={[styles.card, { width: cardW, height: cardH, borderRadius: 26 * s }]}>
          <View style={{ padding: 26 * s, flex: 1 }}>
            <Text style={[styles.eyebrow, { fontSize: 13 * s, letterSpacing: 1 * s }]}>
              {profile.location?.label ? `${profile.location.label} · ${year}` : `My garden · ${year}`}
            </Text>
            <Text style={[styles.lead, { fontSize: 20 * s, marginTop: 30 * s }]}>I grew</Text>
            <Text style={[styles.big, { fontSize: 84 * s, lineHeight: 92 * s }]}>{formatDollars(totals.dollars)}</Text>
            <Text style={[styles.lead, { fontSize: 20 * s }]}>of food in my garden</Text>
            <Text style={[styles.sub, { fontSize: 14 * s, marginTop: 10 * s }]}>
              {totals.lbs > 0 ? `${formatWeightLbs(totals.lbs, units)} picked · ` : ''}what it would cost at the store
            </Text>

            {top.length > 0 ? (
              <View style={{ marginTop: 34 * s, gap: 12 * s }}>
                {top.map((c) => (
                  <View key={c.crop} style={[styles.cropRow, { borderRadius: 18 * s, padding: 10 * s, gap: 12 * s }]}>
                    <CropIcon crop={c.crop} size={34 * s} />
                    <Text style={[styles.cropName, { fontSize: 17 * s }]}>{cropLabel(c.crop)}</Text>
                    <Text style={[styles.cropValue, { fontSize: 15 * s }]}>{formatDollars(c.dollars)}</Text>
                  </View>
                ))}
              </View>
            ) : null}

            <View style={{ flex: 1 }} />
            <View style={[styles.brandRow, { gap: 10 * s }]}>
              <View style={{ width: 50 * s, height: 50 * s, borderRadius: 25 * s, backgroundColor: colors.iconCream, alignItems: 'center', justifyContent: 'center' }}>
                <OwlMark size={46 * s} />
              </View>
              <View>
                <Text style={[styles.brand, { fontSize: 17 * s }]}>Grown with GardenWise</Text>
                <Text style={[styles.url, { fontSize: 13 * s }]}>gardenwise.io</Text>
              </View>
            </View>
          </View>
        </View>

        <View style={[styles.buttons, { width: cardW }]}>
          <TouchableOpacity style={styles.shareButton} onPress={share} accessibilityRole="button">
            <Text style={styles.shareText}>Share</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.closeButton} onPress={onClose} accessibilityRole="button">
            <Text style={styles.closeText}>Close</Text>
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(42,24,16,0.9)',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 18,
  },
  card: { backgroundColor: colors.pine, overflow: 'hidden' },
  eyebrow: { fontFamily: fonts.bodyBold, color: colors.mustard, textTransform: 'uppercase' },
  lead: { fontFamily: fonts.heading, color: colors.onPine },
  big: { fontFamily: fonts.heading, color: colors.mustard },
  sub: { fontFamily: fonts.body, color: colors.pineFoot },
  cropRow: { flexDirection: 'row', alignItems: 'center', backgroundColor: 'rgba(246,235,221,0.12)' },
  cropName: { flex: 1, fontFamily: fonts.bodyBold, color: colors.onPine },
  cropValue: { fontFamily: fonts.bodyBold, color: colors.mustard },
  brandRow: { flexDirection: 'row', alignItems: 'center' },
  brand: { fontFamily: fonts.bodyBold, color: colors.onPine },
  url: { fontFamily: fonts.body, color: colors.pineFoot },
  buttons: { flexDirection: 'row', gap: 10 },
  shareButton: {
    flex: 1,
    backgroundColor: colors.mustard,
    borderRadius: radius.pill,
    paddingVertical: 14,
    alignItems: 'center',
  },
  shareText: { fontFamily: fonts.bodyBold, fontSize: 15, color: colors.ink },
  closeButton: {
    flex: 1,
    borderWidth: 2,
    borderColor: colors.onPine,
    borderRadius: radius.pill,
    paddingVertical: 12,
    alignItems: 'center',
  },
  closeText: { fontFamily: fonts.bodyBold, fontSize: 15, color: colors.onPine },
});
