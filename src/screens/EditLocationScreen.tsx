// EditLocationScreen.tsx
// Lightweight location/sun editor reached from Settings' "Location" row.
// Deliberately NOT the onboarding wizard: no crops/payoff/space/save/email
// steps and no wizard chrome, same pattern as EditCropsScreen.tsx. Before
// this existed, Settings routed "Location" through the full OnboardingScreen,
// which always starts at its first step — so changing your location meant
// paging back through crop selection first.
//
// Saving clears frostDates (when the coordinates actually changed) so
// useFrostDates, now mounted at the app root, re-estimates for the new
// spot instead of keeping the old one's dates. Weather is re-fetched right
// away rather than left to useLiveWeather's staleness check, which could
// otherwise keep showing the old location's forecast for up to 3 hours.

import React, { useRef, useState } from 'react';
import {
  ActivityIndicator,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import * as Location from 'expo-location';
import { SunExposure } from '../engines/scheduleEngine';
import { fetchWeather, geocodeSearch, reverseGeocode } from '../api/weather';
import { getCurrentPositionWithTimeout } from '../api/location';
import { saveProfile } from '../api/storage';
import { GardenProfile, LocationInfo } from '../types';
import { colors, fonts, radius } from '../theme';
import { IconCircle, PillButton, ScreenHeader, TabBar, TabKey } from '../components/ui';
import { IconName } from '../components/icons';

const SUN_OPTIONS: { key: SunExposure; icon: IconName; label: string; description: string }[] = [
  { key: 'full', icon: 'sun', label: 'Full sun all day', description: '6+ hours, no real shade' },
  { key: 'morning', icon: 'partSun', label: 'Morning sun, afternoon shade', description: 'Common in coastal fog areas' },
  { key: 'shade', icon: 'cloud', label: 'Mostly shade', description: 'Dappled or under 4 hrs direct' },
];

export interface EditLocationScreenProps {
  profile: GardenProfile;
  onProfileChange: (p: GardenProfile) => void;
  onBack: () => void;
  activeTab: TabKey;
  onTabPress?: (tab: TabKey) => void;
}

export default function EditLocationScreen({
  profile,
  onProfileChange,
  onBack,
  activeTab,
  onTabPress,
}: EditLocationScreenProps) {
  const [location, setLocation] = useState<LocationInfo | null>(profile.location);
  const [sun, setSun] = useState<SunExposure>(profile.sun);
  const [locating, setLocating] = useState(false);
  const [showManualEntry, setShowManualEntry] = useState(false);
  const [manualQuery, setManualQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [locationHint, setLocationHint] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const manualInputRef = useRef<TextInput>(null);

  function revealManualEntry() {
    setShowManualEntry(true);
    setLocationHint(null);
    requestAnimationFrame(() => manualInputRef.current?.focus());
  }

  async function useMyLocation() {
    setLocating(true);
    setLocationHint(null);
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== 'granted') {
        revealManualEntry();
        setLocationHint('No problem, type your city instead and everything still works.');
        return;
      }
      const pos = await getCurrentPositionWithTimeout();
      const label = await reverseGeocode(pos.coords.latitude, pos.coords.longitude);
      setLocation({ lat: pos.coords.latitude, lon: pos.coords.longitude, label });
    } catch {
      revealManualEntry();
      setLocationHint("Couldn't read your location. Type your city instead.");
    } finally {
      setLocating(false);
    }
  }

  async function searchManualLocation() {
    const query = manualQuery.trim();
    if (!query) {
      setLocationHint('Type an address first.');
      return;
    }
    setSearching(true);
    setLocationHint(null);
    try {
      const found = await geocodeSearch(query);
      if (!found) {
        setLocationHint('No match for that. Try a nearby city or town.');
        return;
      }
      setLocation(found);
    } catch {
      setLocationHint('Search failed. Check your connection and try again.');
    } finally {
      setSearching(false);
    }
  }

  const locationChanged =
    location?.lat !== profile.location?.lat || location?.lon !== profile.location?.lon;
  const canSave = !!location && (locationChanged || sun !== profile.sun) && !saving;

  async function handleSave() {
    if (!location) return;
    setSaving(true);
    try {
      let weather = profile.weather;
      let weatherFetchedAt = profile.weatherFetchedAt;
      if (locationChanged) {
        try {
          weather = await fetchWeather(location.lat, location.lon);
          weatherFetchedAt = new Date().toISOString();
        } catch {
          weather = null;
          weatherFetchedAt = null;
        }
      }
      const updated: GardenProfile = {
        ...profile,
        location,
        sun,
        weather,
        weatherFetchedAt,
        frostDates: locationChanged ? undefined : profile.frostDates,
      };
      onProfileChange(updated);
      await saveProfile(updated);
      onBack();
    } finally {
      setSaving(false);
    }
  }

  return (
    <View style={styles.screen}>
      <ScrollView style={styles.scroll} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <ScreenHeader
          onBack={onBack}
          eyebrow="Your yard"
          title="Location"
          sub="Your location tells us what grows well where you live, and the right week to plant it."
        />

        <TouchableOpacity
          style={[styles.locationCard, location && styles.locationCardSelected]}
          onPress={useMyLocation}
          accessibilityRole="button"
        >
          <IconCircle name="pin" size={42} bg={location ? colors.pine : colors.selectedBg} color={location ? colors.onPine : colors.pine} />
          <View style={{ flex: 1 }}>
            <Text style={styles.locationTitle}>
              {location ? location.label : locating ? 'Locating…' : 'Use my location'}
            </Text>
            <Text style={styles.locationSub}>
              {location ? 'Tap to use your current location instead' : "We'll ask your permission, or you can type it instead"}
            </Text>
            {location ? (
              <Text style={styles.locationCoords}>
                {location.lat.toFixed(2)}°, {location.lon.toFixed(2)}°
              </Text>
            ) : null}
          </View>
          {location ? <IconCircle name="check" size={26} bg={colors.pine} color={colors.onPine} /> : null}
        </TouchableOpacity>
        {locating ? <ActivityIndicator style={styles.spinner} /> : null}

        {!showManualEntry ? (
          <TouchableOpacity onPress={revealManualEntry} accessibilityRole="button">
            <Text style={styles.link}>{location ? 'Search a different address' : 'Enter your address instead'}</Text>
          </TouchableOpacity>
        ) : null}

        {showManualEntry ? (
          <View style={styles.manualRow}>
            <TextInput
              ref={manualInputRef}
              style={styles.input}
              value={manualQuery}
              onChangeText={setManualQuery}
              placeholder="Street address, city, or ZIP"
              placeholderTextColor={colors.inkSoft}
              autoCorrect={false}
              returnKeyType="search"
              onSubmitEditing={searchManualLocation}
              accessibilityLabel="Address"
            />
            <TouchableOpacity
              style={styles.findButton}
              onPress={searchManualLocation}
              disabled={searching}
              accessibilityRole="button"
            >
              {searching ? <ActivityIndicator color={colors.onPine} /> : <Text style={styles.findButtonText}>Find</Text>}
            </TouchableOpacity>
          </View>
        ) : null}

        {locationHint ? (
          <Text style={styles.hint}>{locationHint}</Text>
        ) : (
          <Text style={styles.privacyNote}>
            Coordinates stay on your phone. Only the weather lookup leaves the device, and it needs
            no account.
          </Text>
        )}

        <Text style={styles.sectionLabel}>Sun exposure</Text>
        {SUN_OPTIONS.map((s) => {
          const sel = sun === s.key;
          return (
            <TouchableOpacity
              key={s.key}
              style={[styles.optionRow, sel && styles.optionRowSelected]}
              onPress={() => setSun(s.key)}
              accessibilityRole="radio"
              accessibilityState={{ selected: sel }}
            >
              <IconCircle name={s.icon} size={42} bg={sel ? colors.pine : colors.selectedBg} color={sel ? colors.onPine : colors.pine} />
              <View style={{ flex: 1 }}>
                <Text style={styles.optionLabel}>{s.label}</Text>
                <Text style={styles.optionDescription}>{s.description}</Text>
              </View>
            </TouchableOpacity>
          );
        })}

        <PillButton label="Save" onPress={handleSave} disabled={!canSave} busy={saving} style={{ marginTop: 16 }} />
      </ScrollView>

      <TabBar active={activeTab} onPress={onTabPress} />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.paper },
  scroll: { flex: 1 },
  content: { paddingHorizontal: 16, paddingTop: 16, paddingBottom: 24 },
  locationCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: colors.card,
    borderWidth: 2,
    borderColor: colors.card,
    borderRadius: 20,
    padding: 14,
  },
  locationCardSelected: { borderColor: colors.pine, backgroundColor: colors.selectedBg },
  locationTitle: { fontFamily: fonts.bodyBold, fontSize: 15.5, color: colors.ink },
  locationSub: { fontFamily: fonts.body, fontSize: 13, lineHeight: 18, color: colors.inkSoft, marginTop: 1 },
  locationCoords: { fontFamily: fonts.bodySemiBold, fontSize: 12, color: colors.inkSoft, marginTop: 3 },
  spinner: { marginTop: 10 },
  link: { fontFamily: fonts.bodyBold, fontSize: 14, color: colors.pine, textDecorationLine: 'underline', marginTop: 12 },
  manualRow: { flexDirection: 'row', gap: 8, marginTop: 12 },
  input: {
    flex: 1,
    fontFamily: fonts.body,
    fontSize: 15.5,
    color: colors.ink,
    backgroundColor: colors.card,
    borderRadius: 16,
    paddingHorizontal: 14,
    paddingVertical: 13,
  },
  findButton: { backgroundColor: colors.pine, borderRadius: radius.pill, paddingHorizontal: 20, justifyContent: 'center' },
  findButtonText: { fontFamily: fonts.bodyBold, fontSize: 15, color: colors.onPine },
  hint: { fontFamily: fonts.body, fontSize: 13, lineHeight: 18, color: colors.clay, marginTop: 10 },
  privacyNote: { fontFamily: fonts.body, fontSize: 12.5, lineHeight: 18, color: colors.inkSoft, marginTop: 12 },
  sectionLabel: {
    fontFamily: fonts.bodyBold,
    fontSize: 12,
    letterSpacing: 0.7,
    textTransform: 'uppercase',
    color: colors.inkSoft,
    marginTop: 18,
    marginBottom: 8,
  },
  optionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: colors.card,
    borderWidth: 2,
    borderColor: colors.card,
    borderRadius: 20,
    paddingVertical: 12,
    paddingHorizontal: 14,
    marginBottom: 10,
  },
  optionRowSelected: { borderColor: colors.pine, backgroundColor: colors.selectedBg },
  optionLabel: { fontFamily: fonts.bodyBold, fontSize: 15, color: colors.ink },
  optionDescription: { fontFamily: fonts.body, fontSize: 13, lineHeight: 18, color: colors.inkSoft, marginTop: 1 },
});
