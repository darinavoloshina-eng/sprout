// PaywallScreen.tsx
// Screen 3b from the design handoff — the one destination for every Pro
// upsell (Settings banner, Calendar season lock, Log's year-over-year row).
//
// Real purchases go through RevenueCat (see purchases.ts) once it's been
// configured with a real API key. If that key is ever missing or reset to
// a placeholder, every purchases.ts function reports "not configured" and
// this screen falls back to its original preview behavior instead: a
// local toggle that flips profile.isPro with no payment behind it, so the
// rest of the app's Pro gates (extra crops, year-over-year)
// can still be previewed and tested. That fallback is also why "Turn off
// Pro preview" only shows in the unconfigured case — once real purchases
// are live, isPro should only change because RevenueCat says it did (a
// real purchase, renewal, or cancellation), not because of a local toggle
// the user could tap to dodge paying. A real subscriber gets "Manage
// subscription" instead, which hands off to iOS's own subscription
// settings, same as any other app — except a Lifetime buyer, who gets
// neither: there's no subscription for that settings page to show, and no
// local toggle to dodge, so they just see a plain "it's yours for good"
// line (see profile.isLifetime below).
//
// The auto-renewal disclosure and Privacy Policy/Terms links below the CTA
// are required by App Store review for any subscription offering, real or
// not. Lifetime is a one-time purchase, not a subscription, so it gets its
// own non-renewal disclosure instead (see the plan === 'lifetime' branch).

import React, { useEffect, useState } from 'react';
import { Alert, Linking, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { GardenProfile } from '../types';
import { saveProfile } from '../api/storage';
import { colors, fonts, radius } from '../theme';
import { IconName, LineIcon } from '../components/icons';
import { IconCircle, PillButton } from '../components/ui';
import { PRIVACY_POLICY_URL, TERMS_URL } from '../legal';
import { fetchPlans, isConfigured, purchase, restore as restorePurchases, SubscriptionPlans } from '../purchases';

const BENEFITS: { icon: IconName; title: string; body: string }[] = [
  {
    icon: 'sprout',
    title: 'Every crop',
    body: '37 vegetables, 10 herbs, 6 fruits, and 15 fruit trees and berry bushes, each with step-by-step guidance',
  },
  {
    icon: 'basket',
    title: 'Grow as much as you like',
    body: 'A bigger garden means more food. Add a whole row of crops, a fruit tree or two, and every herb you cook with',
  },
  {
    icon: 'heart',
    title: 'Support an independent app',
    body: 'GardenWise is made by one person. Pro keeps it growing, with new crops and features',
  },
];

const MANAGE_SUBSCRIPTIONS_URL = 'https://apps.apple.com/account/subscriptions';

export interface PaywallScreenProps {
  profile: GardenProfile;
  onProfileChange: (p: GardenProfile) => void;
  onClose: () => void;
  /** After a successful purchase (or preview unlock), instead of onClose —
   * App shows ProWelcomeScreen next. Not called for Restore: that's a
   * returning customer, not a new one. */
  onPurchased: (isPreview: boolean) => void;
  /** False during onboarding: there's no saved garden yet, so the result
   * goes back through onProfileChange and onboarding saves it with the
   * new garden. */
  persist?: boolean;
}

export default function PaywallScreen({ profile, onProfileChange, onClose, onPurchased, persist = true }: PaywallScreenProps) {
  const [plan, setPlan] = useState<'monthly' | 'yearly' | 'lifetime'>('yearly');
  const [plans, setPlans] = useState<SubscriptionPlans>({ monthly: null, yearly: null, lifetime: null });
  const [busy, setBusy] = useState(false);
  const real = isConfigured();

  useEffect(() => {
    if (real) fetchPlans().then(setPlans);
  }, [real]);

  function setPro(isPro: boolean, isLifetime = false) {
    const updated: GardenProfile = { ...profile, isPro, isLifetime };
    onProfileChange(updated);
    if (persist) saveProfile(updated).catch(() => {});
  }

  async function handlePurchase() {
    if (!real) {
      setPro(true, plan === 'lifetime');
      // ProWelcomeScreen says this is a preview, not a real purchase.
      onPurchased(true);
      return;
    }
    const pkg = plan === 'yearly' ? plans.yearly : plan === 'lifetime' ? plans.lifetime : plans.monthly;
    if (!pkg) {
      Alert.alert('Not available yet', "This plan isn't ready in the store yet. Try again in a moment.");
      return;
    }
    setBusy(true);
    const outcome = await purchase(pkg);
    setBusy(false);
    if (outcome === 'success') {
      setPro(true, plan === 'lifetime');
      onPurchased(false);
    } else if (outcome === 'error') {
      Alert.alert('Purchase failed', 'Something went wrong completing the purchase. Check your connection and try again.');
    }
    // 'cancelled' — the user dismissed the system purchase sheet themselves, nothing to say.
  }

  async function handleRestore() {
    if (!real) {
      Alert.alert('Nothing to restore', "There's no payment account behind GardenWise Pro yet, so there's nothing to restore from.");
      return;
    }
    setBusy(true);
    const status = await restorePurchases();
    setBusy(false);
    if (status.isPro) {
      setPro(true, status.isLifetime);
      Alert.alert('Restored', 'Your GardenWise Pro subscription is back.');
      onClose();
    } else {
      Alert.alert('Nothing to restore', "We couldn't find an active subscription for this Apple ID.");
    }
  }

  function cancelPreview() {
    setPro(false);
  }

  const monthlyPrice = plans.monthly?.product.priceString ?? '$5.99';
  const yearlyPrice = plans.yearly?.product.priceString ?? '$39.99';
  const lifetimePrice = plans.lifetime?.product.priceString ?? '$99.99';
  // Yearly's real saving and monthly equivalent, worked out from the live
  // prices so they stay right in every country and after a price change.
  const monthlyNum = plans.monthly?.product.price ?? 5.99;
  const yearlyNum = plans.yearly?.product.price ?? 39.99;
  const currency = plans.yearly?.product.currencyCode ?? 'USD';
  const savePct = monthlyNum > 0 ? Math.floor((1 - yearlyNum / (monthlyNum * 12)) * 100) : 0;
  let perMonth = '';
  try {
    perMonth = new Intl.NumberFormat(undefined, { style: 'currency', currency }).format(Math.floor((yearlyNum / 12) * 100) / 100);
  } catch {
    perMonth = '';
  }

  // Yearly first and pre-selected: gardening is seasonal, and a year carries
  // people through winter to the next spring (pricing change 2026-12-17).
  const planRows: { key: 'monthly' | 'yearly' | 'lifetime'; label: string; unit: string; price: string; tag?: string }[] = [
    {
      key: 'yearly',
      label: 'Yearly',
      unit: perMonth ? `Just ${perMonth} a month, billed yearly` : 'billed once a year',
      price: yearlyPrice,
      tag: savePct >= 5 ? `Best value · Save ${savePct}%` : 'Best value',
    },
    { key: 'monthly', label: 'Monthly', unit: 'per month', price: monthlyPrice },
    { key: 'lifetime', label: 'Lifetime', unit: 'pay once, yours for good', price: lifetimePrice },
  ];

  return (
    <View style={styles.screen}>
      <ScrollView style={styles.scroll} contentContainerStyle={styles.content}>
        <View style={styles.topRow}>
          <TouchableOpacity onPress={onClose} accessibilityRole="button" accessibilityLabel="Close" hitSlop={10}>
            <LineIcon name="close" size={22} color={colors.onPine} strokeWidth={2.2} />
          </TouchableOpacity>
          <TouchableOpacity onPress={handleRestore} accessibilityRole="button" disabled={busy} hitSlop={10}>
            <Text style={styles.restoreText}>Restore</Text>
          </TouchableOpacity>
        </View>

        <View style={styles.badge}>
          <Text style={styles.badgeText}>GardenWise Pro</Text>
        </View>
        <Text style={styles.headline}>
          {profile.isPro ? "You're on\nGardenWise Pro" : 'Grow more of\nyour own food'}
        </Text>
        <Text style={styles.sub}>
          {profile.isPro
            ? real
              ? profile.isLifetime
                ? 'Thanks for buying GardenWise Pro for life.'
                : 'Thanks for subscribing.'
              : 'This is a local preview, not a real subscription.'
            : 'Free includes every feature for up to 4 crops. Pro is for the garden you dream of.'}
        </Text>

        <View style={styles.benefits}>
          {BENEFITS.map((b) => (
            <View key={b.title} style={styles.benefitRow}>
              <IconCircle name={b.icon} size={36} bg={colors.onPine} color={colors.pine} />
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={styles.benefitTitle}>{b.title}</Text>
                <Text style={styles.benefitBody}>{b.body}</Text>
              </View>
            </View>
          ))}
        </View>

        <View style={styles.spacer} />

        {profile.isPro ? (
          <>
            {real && profile.isLifetime ? (
              <Text style={styles.finePrint}>It's yours for good: no subscription, nothing to renew or cancel.</Text>
            ) : (
              <>
                <PillButton
                  variant="cream"
                  label={real ? 'Manage subscription' : 'Turn off Pro preview'}
                  onPress={real ? () => Linking.openURL(MANAGE_SUBSCRIPTIONS_URL) : cancelPreview}
                />
                <Text style={styles.finePrint}>
                  {real
                    ? 'Opens your Apple ID subscription settings, where you can change plans or cancel.'
                    : 'Switches you back to the free tier locally, no account or payment involved.'}
                </Text>
              </>
            )}
          </>
        ) : (
          <>
            <View style={styles.plans}>
              {planRows.map((p) => {
                const sel = plan === p.key;
                return (
                  <TouchableOpacity
                    key={p.key}
                    style={[styles.planRow, sel && styles.planRowSelected]}
                    onPress={() => setPlan(p.key)}
                    accessibilityRole="radio"
                    accessibilityState={{ selected: sel }}
                    accessibilityLabel={`${p.label}, ${p.price}, ${p.unit}`}
                  >
                    <View style={{ flex: 1 }}>
                      <View style={styles.planLabelRow}>
                        <Text style={[styles.planLabel, sel && styles.inkText]}>{p.label}</Text>
                        {p.tag ? (
                          <View style={styles.saveTag}>
                            <Text style={styles.saveTagText}>{p.tag}</Text>
                          </View>
                        ) : null}
                      </View>
                      <Text style={[styles.planUnit, sel && styles.inkSoftText]}>{p.unit}</Text>
                    </View>
                    <Text style={[styles.planPrice, sel && styles.inkText]}>{p.price}</Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            <PillButton
              variant="mustard"
              busy={busy}
              label={plan === 'lifetime' ? 'Get lifetime access' : 'Start 14-day free trial'}
              onPress={handlePurchase}
            />
            {plan === 'lifetime' ? (
              <>
                {!real ? (
                  <Text style={styles.finePrint}>
                    Local preview only, nothing is charged. Real pricing would be {lifetimePrice}, once.
                  </Text>
                ) : null}
                <Text style={styles.finePrint}>
                  {real ? 'A one-time payment of' : 'Once billing is enabled, a one-time payment of'} {lifetimePrice}{' '}
                  is charged to your Apple ID account. Access never expires: no subscription, nothing to renew or
                  cancel.
                </Text>
              </>
            ) : (
              <>
                {!real ? (
                  <Text style={styles.finePrint}>
                    Local preview only, nothing is charged. Real pricing would be{' '}
                    {plan === 'yearly' ? yearlyPrice + '/year' : monthlyPrice + '/month'} after a trial.
                  </Text>
                ) : null}
                <Text style={styles.finePrint}>
                  {real ? '' : 'Once billing is enabled: '}
                  {`Free for 14 days, then ${plan === 'yearly' ? yearlyPrice + '/year' : monthlyPrice + '/month'}, charged to your Apple ID account when the trial ends. `}
                  Subscriptions auto-renew unless turned off at least 24 hours before the current period ends, and can
                  be managed or cancelled anytime in your device's Account Settings.
                </Text>
              </>
            )}
            <View style={styles.legalRow}>
              <TouchableOpacity onPress={() => Linking.openURL(PRIVACY_POLICY_URL)} accessibilityRole="link">
                <Text style={styles.legalLink}>Privacy Policy</Text>
              </TouchableOpacity>
              <Text style={styles.legalDot}>·</Text>
              <TouchableOpacity onPress={() => Linking.openURL(TERMS_URL)} accessibilityRole="link">
                <Text style={styles.legalLink}>Terms of Use</Text>
              </TouchableOpacity>
            </View>
          </>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.pine },
  scroll: { flex: 1 },
  content: { flexGrow: 1, paddingHorizontal: 16, paddingTop: 16, paddingBottom: 16 },
  topRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 },
  restoreText: { fontFamily: fonts.bodyBold, fontSize: 14, color: colors.pineFoot },
  badge: {
    alignSelf: 'flex-start',
    backgroundColor: colors.mustard,
    borderRadius: radius.pill,
    paddingVertical: 4,
    paddingHorizontal: 12,
    marginBottom: 12,
  },
  badgeText: { fontFamily: fonts.bodyBold, fontSize: 12.5, color: colors.ink },
  headline: { fontFamily: fonts.heading, fontSize: 40, lineHeight: 42, color: colors.onPine },
  sub: { fontFamily: fonts.body, fontSize: 14.5, lineHeight: 21, color: colors.pineFoot, marginTop: 12, marginBottom: 16 },
  benefits: { gap: 16 },
  benefitRow: { flexDirection: 'row', gap: 12, alignItems: 'flex-start' },
  benefitTitle: { fontFamily: fonts.bodyBold, fontSize: 15, color: colors.onPine },
  benefitBody: { fontFamily: fonts.body, fontSize: 13, lineHeight: 18, color: colors.pineFoot, marginTop: 4 },
  spacer: { flex: 1, minHeight: 22 },
  plans: { gap: 8, marginBottom: 16 },
  planRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(246,235,221,0.08)',
    borderWidth: 1.5,
    borderColor: 'rgba(246,235,221,0.35)',
    borderRadius: 20,
    paddingVertical: 12,
    paddingHorizontal: 16,
    minHeight: 64,
  },
  planRowSelected: { backgroundColor: colors.onPine, borderColor: colors.mustard, borderWidth: 2.5 },
  planLabelRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  planLabel: { fontFamily: fonts.bodyBold, fontSize: 15.5, color: colors.onPine },
  planUnit: { fontFamily: fonts.body, fontSize: 13, color: colors.pineFoot, marginTop: 4 },
  planPrice: { fontFamily: fonts.heading, fontSize: 24, color: colors.onPine },
  inkText: { color: colors.ink },
  inkSoftText: { color: colors.inkSoft },
  saveTag: { backgroundColor: colors.mustard, borderRadius: radius.pill, paddingVertical: 2, paddingHorizontal: 9 },
  saveTagText: { fontFamily: fonts.bodyBold, fontSize: 11.5, color: colors.ink },
  finePrint: {
    textAlign: 'center',
    fontFamily: fonts.body,
    fontSize: 11.5,
    lineHeight: 16,
    color: colors.pineFoot,
    paddingTop: 12,
  },
  legalRow: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 8, paddingTop: 12 },
  legalLink: { fontFamily: fonts.bodySemiBold, fontSize: 12, color: colors.pineFoot, textDecorationLine: 'underline' },
  legalDot: { fontFamily: fonts.body, fontSize: 12, color: colors.pineFoot },
});
