// TrialCard.tsx
// "Try Pro free for 14 days": shown once on Home after setup (it used to sit
// on setup's last screen, which now only asks for the Sunday email).

import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { colors, fonts, radius } from '../theme';
import { LineIcon } from './icons';

const BULLETS = [
  'Grow as many crops as you like',
  'Room for the whole garden: veggies, herbs, berries and trees',
  'Supports an independent app',
];

export function TrialCard({ onStart, onClose }: { onStart: () => void; onClose?: () => void }) {
  return (
    <TouchableOpacity style={styles.card} onPress={onStart} accessibilityRole="button" accessibilityLabel="Try Pro free for 14 days">
      {onClose ? (
        <TouchableOpacity onPress={onClose} style={styles.close} accessibilityRole="button" accessibilityLabel="Hide this card">
          <LineIcon name="close" size={18} color={colors.onPine} />
        </TouchableOpacity>
      ) : null}
      <View style={[styles.headRow, onClose ? { marginRight: 32 } : null]}>
        <Text style={styles.eyebrow}>GardenWise Pro</Text>
        <View style={styles.rule} />
        <Text style={styles.price}>$2.99/mo</Text>
      </View>
      <Text style={styles.title}>Try Pro free for 14 days</Text>
      <View style={{ gap: 6, marginBottom: 12 }}>
        {BULLETS.map((b) => (
          <View key={b} style={styles.bulletRow}>
            <LineIcon name="check" size={15} color={colors.mustard} strokeWidth={2.4} />
            <Text style={styles.bullet}>{b}</Text>
          </View>
        ))}
      </View>
      <View style={styles.cta}>
        <Text style={styles.ctaText}>Start free trial</Text>
      </View>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: colors.pine, borderRadius: 24, padding: 16 },
  close: { position: 'absolute', top: 10, right: 10, padding: 4, zIndex: 1 },
  headRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 8 },
  eyebrow: { fontFamily: fonts.bodyBold, fontSize: 12, letterSpacing: 0.7, textTransform: 'uppercase', color: colors.mustard },
  rule: { flex: 1, height: 1, backgroundColor: 'rgba(246,235,221,0.25)' },
  price: { fontFamily: fonts.bodyBold, fontSize: 13, color: colors.onPine },
  title: { fontFamily: fonts.heading, fontSize: 26, lineHeight: 30, color: colors.onPine, marginBottom: 12 },
  bulletRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  bullet: { flex: 1, fontFamily: fonts.body, fontSize: 14, lineHeight: 19, color: colors.pineFoot },
  cta: { backgroundColor: colors.mustard, borderRadius: radius.pill, paddingVertical: 12, alignItems: 'center' },
  ctaText: { fontFamily: fonts.bodyBold, fontSize: 15, color: colors.ink },
});
