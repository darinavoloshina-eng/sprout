// SettingsScreen.tsx
// Screen 1g from the design handoff. Adapted for honesty against what the
// app actually has: no export — that row is shown as informational rather
// than wired to a feature that doesn't exist. Subscription is real (see
// purchases.ts/PaywallScreen.tsx); crops, location, units, email, the
// notification toggle, and the Watering section below are all real too and
// read/write the saved profile. Email is editable here in case onboarding's
// email step was skipped or the address changes — see types.ts for why
// having an email on file and opting into marketing (the toggle below) are
// two separate, independently-tracked things.
//
// Setup asks only "by hand, or turn it on and let it run" (see
// OnboardingScreen.tsx); this section changes that later and holds the
// optional drip details (line spacing, emitter flow).
//
// Units is a display preference only — everything stays stored in imperial
// (see utils/units.ts) so scheduleEngine's calibrated formulas never see a
// metric branch; only the labels here and elsewhere convert.

import React, { useState } from 'react';
import Constants from 'expo-constants';
import { Alert, Linking, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import {
  EMITTER_GPH_OPTIONS,
  EMITTER_SPACING_OPTIONS,
  LINE_SPACING_OPTIONS,
  WateringMethod,
} from '../engines/scheduleEngine';
import { GardenProfile } from '../types';
import { colors, fonts, radius } from '../theme';
import { cropLabel } from '../cropMeta';
import { saveProfile } from '../api/storage';
import { recordEmailOptIn } from '../api/subscribe';
import { syncGarden } from '../api/gardenSync';
import { formatFlowGph, formatLengthIn, UnitSystem } from '../utils/units';
import { IconCircle, ScreenHeader, TabBar, TabKey } from '../components/ui';
import { IconName, LineIcon } from '../components/icons';
import { PRIVACY_POLICY_URL } from '../legal';
import { isConfigured as isPurchasesConfigured } from '../purchases';
import { AFFILIATE_DISCLOSURE } from '../affiliate';

const METHOD_OPTIONS: { key: WateringMethod; icon: IconName; label: string }[] = [
  { key: 'drip', icon: 'drop', label: 'Drip' },
  { key: 'hand', icon: 'can', label: 'Hand' },
];

const UNIT_OPTIONS: { key: UnitSystem; label: string }[] = [
  { key: 'imperial', label: '°F / in' },
  { key: 'metric', label: '°C / cm' },
];

/** "(preview)" only belongs on the local, unpaid toggle PaywallScreen falls
 * back to when purchases aren't configured — a real subscriber (or
 * lifetime buyer) was quietly getting the same label, which reads as "this
 * isn't a real purchase" to someone who just paid. See PaywallScreen.tsx
 * for the same real/preview distinction. */
function subscriptionRowValue(profile: GardenProfile): string {
  if (!profile.isPro) return 'Free plan';
  if (!isPurchasesConfigured()) return 'GardenWise Pro (preview)';
  return profile.isLifetime ? 'GardenWise Pro (lifetime)' : 'GardenWise Pro';
}

function joinNames(names: string[]): string {
  if (names.length === 0) return '';
  if (names.length === 1) return names[0];
  if (names.length === 2) return `${names[0]} and ${names[1]}`;
  return `${names.slice(0, -1).join(', ')}, and ${names[names.length - 1]}`;
}

export interface SettingsScreenProps {
  profile: GardenProfile;
  onProfileChange: (p: GardenProfile) => void;
  onEditGarden: () => void;
  onEditCrops: () => void;
  onDeleteAccount: () => void;
  onOpenPaywall: () => void;
  activeTab?: TabKey;
  onTabPress?: (tab: TabKey) => void;
}

export default function SettingsScreen({
  profile,
  onProfileChange,
  onEditGarden,
  onEditCrops,
  onDeleteAccount,
  onOpenPaywall,
  activeTab = 'settings',
  onTabPress,
}: SettingsScreenProps) {
  function toggleNotifications() {
    const updated: GardenProfile = {
      ...profile,
      notificationsEnabled: !profile.notificationsEnabled,
    };
    onProfileChange(updated);
    saveProfile(updated).catch(() => {});
  }

  // "Harvest and recipe ideas": missing means on (see types.ts). Only
  // meaningful while garden reminders are on, since it rides on them.
  const kitchenOn = profile.kitchenRemindersEnabled !== false;
  function toggleKitchenReminders() {
    const updated: GardenProfile = { ...profile, kitchenRemindersEnabled: !kitchenOn };
    onProfileChange(updated);
    saveProfile(updated).catch(() => {});
  }

  function updateWatering(patch: Partial<GardenProfile>) {
    const updated: GardenProfile = { ...profile, ...patch };
    onProfileChange(updated);
    saveProfile(updated).catch(() => {});
  }

  const [emailDraft, setEmailDraft] = useState(profile.email ?? '');

  function saveEmail() {
    const trimmed = emailDraft.trim();
    setEmailDraft(trimmed);
    if (trimmed !== (profile.email ?? '')) {
      updateWatering({ email: trimmed || undefined });
    }
  }

  const EMAIL_RE = /\S+@\S+\.\S+/;

  function toggleEmailOptIn() {
    const email = (emailDraft.trim() || profile.email || '').trim();
    if (!profile.emailOptIn && !EMAIL_RE.test(email)) {
      Alert.alert('Add your email first', 'Enter a valid email above, then turn this on.');
      return;
    }
    const next = !profile.emailOptIn;
    updateWatering({ emailOptIn: next });
    // Recorded both ways, so the list knows who opted out — not just who
    // never opted in.
    recordEmailOptIn(email, next);
  }

  async function toggleEmailReminders() {
    const email = (emailDraft.trim() || profile.email || '').trim();
    if (!profile.emailRemindersEnabled && !EMAIL_RE.test(email)) {
      Alert.alert('Add your email first', 'Enter a valid email above, then turn this on.');
      return;
    }
    const next = !profile.emailRemindersEnabled;
    const updated: GardenProfile = { ...profile, email, emailRemindersEnabled: next };
    onProfileChange(updated);
    saveProfile(updated).catch(() => {});
    if (!next) return;
    // Synced right away (App's own sync is debounced) so the confirmation
    // email is already on its way when this alert says it is.
    const result = await syncGarden(updated);
    if (result && !result.sending) {
      // Sending isn't switched on server-side yet — see EMAIL_SENDING_ENABLED
      // in subscribe-worker/wrangler.toml. Don't promise an inbox link.
      Alert.alert(
        "You're on the list",
        "The weekly garden email is starting soon. We'll send a quick confirmation to " + email + ' first.'
      );
    } else if (result && !result.confirmed) {
      Alert.alert('Check your inbox', `We sent a link to ${email}. Tap it to start getting your Sunday garden email.`);
    } else if (!result) {
      Alert.alert("Couldn't reach GardenWise", "We'll keep trying in the background. Your weekly email starts once you confirm the link we send.");
    }
  }

  const cropNames = profile.crops.filter((c) => c !== 'other').map(cropLabel);
  const units: UnitSystem = profile.units ?? 'imperial';

  return (
    <View style={styles.screen}>
      <ScrollView style={styles.scroll} contentContainerStyle={styles.content}>
        <ScreenHeader eyebrow="GardenWise" title="Settings" />

        {!profile.isPro ? (
          <TouchableOpacity style={styles.proBanner} onPress={onOpenPaywall} accessibilityRole="button">
            <IconCircle name="star" size={40} bg={colors.mustard} color={colors.ink} />
            <View style={{ flex: 1 }}>
              <Text style={styles.proTitle}>Try Pro free for 14 days</Text>
              <Text style={styles.proSub}>Every crop you want · then $2.99/mo</Text>
            </View>
            <Text style={styles.proChevron}>›</Text>
          </TouchableOpacity>
        ) : null}

        <Text style={styles.sectionLabel}>Account</Text>
        <View style={styles.group}>
          <View style={styles.fieldRow}>
            <Text style={styles.rowLabel}>Email</Text>
            <TextInput
              style={styles.emailInput}
              value={emailDraft}
              onChangeText={setEmailDraft}
              onBlur={saveEmail}
              onSubmitEditing={saveEmail}
              placeholder="you@example.com"
              placeholderTextColor={colors.inkSoft}
              keyboardType="email-address"
              autoCapitalize="none"
              autoCorrect={false}
              accessibilityLabel="Email address"
            />
          </View>
          <View style={styles.divider} />
          <TouchableOpacity
            style={styles.row}
            onPress={toggleEmailOptIn}
            accessibilityRole="switch"
            accessibilityState={{ checked: !!profile.emailOptIn }}
          >
            <View style={{ flex: 1 }}>
              <Text style={styles.rowLabel}>Email updates</Text>
              <Text style={styles.rowSub}>Occasional garden tips and product news</Text>
            </View>
            <View style={[styles.switch, profile.emailOptIn && styles.switchOn]}>
              <View style={[styles.knob, profile.emailOptIn && styles.knobOn]} />
            </View>
          </TouchableOpacity>
          <View style={styles.divider} />
          <TouchableOpacity
            style={styles.row}
            onPress={toggleEmailReminders}
            accessibilityRole="switch"
            accessibilityState={{ checked: !!profile.emailRemindersEnabled }}
          >
            <View style={{ flex: 1 }}>
              <Text style={styles.rowLabel}>Weekly garden email</Text>
              <Text style={styles.rowSub}>Sunday evening: the week's jobs and watering plan</Text>
            </View>
            <View style={[styles.switch, profile.emailRemindersEnabled && styles.switchOn]}>
              <View style={[styles.knob, profile.emailRemindersEnabled && styles.knobOn]} />
            </View>
          </TouchableOpacity>
          <View style={styles.divider} />
          <TouchableOpacity style={styles.row} onPress={onOpenPaywall} accessibilityRole="button">
            <Text style={styles.rowLabel}>Subscription</Text>
            <Text style={styles.rowValue}>{subscriptionRowValue(profile)} ›</Text>
          </TouchableOpacity>
        </View>

        <Text style={styles.sectionLabel}>Garden</Text>
        <View style={styles.group}>
          <TouchableOpacity style={[styles.row, styles.rowBordered]} onPress={onEditCrops} accessibilityRole="button">
            <Text style={styles.rowLabel}>Crops</Text>
            <Text style={styles.rowValue}>
              {cropNames.length ? joinNames(cropNames) : 'None yet'} ›
            </Text>
          </TouchableOpacity>
          <TouchableOpacity style={[styles.row, styles.rowBordered]} onPress={onEditGarden} accessibilityRole="button">
            <Text style={styles.rowLabel}>Location</Text>
            <Text style={styles.rowValue}>{profile.location?.label ?? 'Not set'} ›</Text>
          </TouchableOpacity>
          <View style={styles.fieldRow}>
            <Text style={styles.rowLabel}>Units</Text>
            <View style={styles.pillRow}>
              {UNIT_OPTIONS.map((u) => {
                const sel = units === u.key;
                return (
                  <TouchableOpacity
                    key={u.key}
                    style={[styles.fieldPill, sel && styles.fieldPillSelected]}
                    onPress={() => updateWatering({ units: u.key })}
                    accessibilityRole="radio"
                    accessibilityState={{ selected: sel }}
                  >
                    <Text style={sel ? styles.fieldPillTextSelected : styles.fieldPillText}>{u.label}</Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>
        </View>

        <Text style={styles.sectionLabel}>Watering</Text>
        <View style={styles.group}>
          <View style={[styles.fieldRow, styles.rowBordered]}>
            <Text style={styles.rowLabel}>Method</Text>
            <View style={styles.pillRow}>
              {METHOD_OPTIONS.map((m) => {
                const sel = profile.method === m.key;
                return (
                  <TouchableOpacity
                    key={m.key}
                    style={[styles.fieldPill, sel && styles.fieldPillSelected]}
                    onPress={() => updateWatering({ method: m.key })}
                    accessibilityRole="radio"
                    accessibilityState={{ selected: sel }}
                  >
                    <LineIcon name={m.icon} size={15} color={sel ? colors.onPine : colors.ink} />
                    <Text style={sel ? styles.fieldPillTextSelected : styles.fieldPillText}>{m.label}</Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>

          {profile.method === 'drip' ? (
            <>
              <View style={[styles.fieldRow, styles.rowBordered]}>
                <Text style={styles.rowLabel}>Line spacing <Text style={styles.optionalHint}>(optional)</Text></Text>
                <View style={styles.pillRow}>
                  {LINE_SPACING_OPTIONS.map((v) => {
                    const sel = profile.lineSpacingIn === v;
                    return (
                      <TouchableOpacity
                        key={v}
                        style={[styles.fieldPill, sel && styles.fieldPillSelected]}
                        onPress={() => updateWatering({ lineSpacingIn: sel ? undefined : v })}
                        accessibilityRole="radio"
                        accessibilityState={{ selected: sel }}
                      >
                        <Text style={sel ? styles.fieldPillTextSelected : styles.fieldPillText}>
                          {formatLengthIn(v, units)}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </View>
              <View style={[styles.fieldRow, styles.rowBordered]}>
                <Text style={styles.rowLabel}>Emitter spacing <Text style={styles.optionalHint}>(optional)</Text></Text>
                <View style={styles.pillRow}>
                  {EMITTER_SPACING_OPTIONS.map((v) => {
                    const sel = profile.emitterSpacingIn === v;
                    return (
                      <TouchableOpacity
                        key={v}
                        style={[styles.fieldPill, sel && styles.fieldPillSelected]}
                        onPress={() => updateWatering({ emitterSpacingIn: sel ? undefined : v })}
                        accessibilityRole="radio"
                        accessibilityState={{ selected: sel }}
                      >
                        <Text style={sel ? styles.fieldPillTextSelected : styles.fieldPillText}>
                          {formatLengthIn(v, units)}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </View>
              <View style={styles.fieldRow}>
                <Text style={styles.rowLabel}>Emitter flow <Text style={styles.optionalHint}>(optional)</Text></Text>
                <View style={styles.pillRow}>
                  {EMITTER_GPH_OPTIONS.map((v) => {
                    const sel = profile.emitterGph === v;
                    return (
                      <TouchableOpacity
                        key={v}
                        style={[styles.fieldPill, sel && styles.fieldPillSelected]}
                        onPress={() => updateWatering({ emitterGph: sel ? undefined : v })}
                        accessibilityRole="radio"
                        accessibilityState={{ selected: sel }}
                      >
                        <Text style={sel ? styles.fieldPillTextSelected : styles.fieldPillText}>
                          {formatFlowGph(v, units)}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </View>
            </>
          ) : null}
        </View>

        <Text style={styles.sectionLabel}>Notifications</Text>
        <View style={styles.group}>
          <TouchableOpacity
            style={[styles.row, styles.rowBordered]}
            onPress={toggleNotifications}
            accessibilityRole="switch"
            accessibilityState={{ checked: profile.notificationsEnabled }}
          >
            <View style={{ flex: 1 }}>
              <Text style={styles.rowLabel}>Garden reminders</Text>
              <Text style={styles.rowSub}>A heads-up when your plants need you, so they grow healthier and give you more food. Never a daily ping.</Text>
            </View>
            <View style={[styles.switch, profile.notificationsEnabled && styles.switchOn]}>
              <View style={[styles.knob, profile.notificationsEnabled && styles.knobOn]} />
            </View>
          </TouchableOpacity>
          {profile.notificationsEnabled ? (
            <TouchableOpacity
              style={[styles.row, styles.rowBordered]}
              onPress={toggleKitchenReminders}
              accessibilityRole="switch"
              accessibilityState={{ checked: kitchenOn }}
            >
              <View style={{ flex: 1 }}>
                <Text style={styles.rowLabel}>Harvest and recipe ideas</Text>
                <Text style={styles.rowSub}>When something's almost ready to pick, a recipe to cook it. At most once a week.</Text>
              </View>
              <View style={[styles.switch, kitchenOn && styles.switchOn]}>
                <View style={[styles.knob, kitchenOn && styles.knobOn]} />
              </View>
            </TouchableOpacity>
          ) : null}
          <View style={styles.row}>
            <View style={{ flex: 1 }}>
              <Text style={styles.rowLabel}>Grow-more tips</Text>
              <Text style={styles.rowSub}>When to feed, prune, and pick for a bigger harvest</Text>
            </View>
            <View style={styles.includedRow}>
              <LineIcon name="check" size={14} color={colors.pine} strokeWidth={2.4} />
              <Text style={styles.includedTag}>Included</Text>
            </View>
          </View>
        </View>

        <Text style={styles.sectionLabel}>Data & privacy</Text>
        <View style={styles.group}>
          <TouchableOpacity
            style={[styles.row, styles.rowBordered]}
            onPress={() => Linking.openURL(PRIVACY_POLICY_URL)}
            accessibilityRole="button"
          >
            <Text style={styles.rowLabel}>Privacy policy</Text>
            <Text style={styles.rowValue}>›</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.row} onPress={onDeleteAccount} accessibilityRole="button">
            <Text style={styles.deleteLabel}>Delete account</Text>
            <Text style={styles.deleteChevron}>›</Text>
          </TouchableOpacity>
        </View>

        <Text style={styles.footer}>GardenWise {Constants.expoConfig?.version ?? ''} · your garden data is never sold</Text>
        <Text style={styles.footer}>{AFFILIATE_DISCLOSURE}</Text>
      </ScrollView>

      <TabBar active={activeTab} onPress={onTabPress} />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.paper },
  scroll: { flex: 1 },
  content: { paddingHorizontal: 16, paddingTop: 16, paddingBottom: 24, gap: 10 },
  proBanner: {
    backgroundColor: colors.pine,
    borderRadius: 22,
    paddingVertical: 14,
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginTop: -6,
  },
  proTitle: { fontFamily: fonts.bodyBold, fontSize: 15.5, color: colors.onPine },
  proSub: { fontFamily: fonts.body, fontSize: 13, color: colors.pineFoot, marginTop: 1 },
  proChevron: { fontFamily: fonts.body, fontSize: 22, color: colors.onPine },
  sectionLabel: {
    fontFamily: fonts.bodyBold,
    fontSize: 12,
    letterSpacing: 0.7,
    textTransform: 'uppercase',
    color: colors.inkSoft,
    marginTop: 10,
  },
  group: { backgroundColor: colors.card, borderRadius: 20, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 14, paddingHorizontal: 16, minHeight: 52 },
  rowBordered: { borderBottomWidth: 1, borderBottomColor: colors.line },
  fieldRow: { paddingVertical: 14, paddingHorizontal: 16, gap: 10 },
  pillRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  fieldPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderWidth: 1.5,
    borderColor: colors.ink,
    borderRadius: radius.pill,
    paddingVertical: 7,
    paddingHorizontal: 13,
  },
  fieldPillSelected: { backgroundColor: colors.pine, borderColor: colors.pine },
  fieldPillText: { fontFamily: fonts.bodyBold, fontSize: 13, color: colors.ink },
  fieldPillTextSelected: { fontFamily: fonts.bodyBold, fontSize: 13, color: colors.onPine },
  emailInput: {
    backgroundColor: colors.paper,
    borderRadius: 14,
    paddingVertical: 11,
    paddingHorizontal: 14,
    fontFamily: fonts.body,
    fontSize: 15,
    color: colors.ink,
  },
  divider: { height: 1, backgroundColor: colors.line, marginHorizontal: 16 },
  rowLabel: { fontFamily: fonts.bodyBold, fontSize: 15, color: colors.ink },
  optionalHint: { fontFamily: fonts.body, fontSize: 13, color: colors.inkSoft },
  rowSub: { fontFamily: fonts.body, fontSize: 13, lineHeight: 18, color: colors.inkSoft, marginTop: 1 },
  rowValue: { fontFamily: fonts.body, fontSize: 14, color: colors.inkSoft },
  switch: { width: 50, height: 30, borderRadius: 15, backgroundColor: colors.line, justifyContent: 'center' },
  switchOn: { backgroundColor: colors.pine },
  knob: { width: 24, height: 24, borderRadius: 12, backgroundColor: colors.card, marginLeft: 3 },
  knobOn: { marginLeft: 23 },
  includedRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  includedTag: { fontFamily: fonts.bodyBold, fontSize: 13, color: colors.pine },
  deleteLabel: { flex: 1, fontFamily: fonts.bodyBold, fontSize: 15, color: colors.clay },
  deleteChevron: { fontFamily: fonts.body, fontSize: 22, color: colors.clay },
  footer: { textAlign: 'center', fontFamily: fonts.body, fontSize: 12, color: colors.inkSoft, paddingVertical: 8 },
});
