// storage.ts
// The profile lives on the device. No account, no server, no userId — which
// also means no data leaves the phone, so App Privacy can be declared as
// "Data Not Collected".
//
// If you later add multi-device sync, this is the seam to change: keep these
// four function signatures and swap the body for a Supabase call.

import AsyncStorage from '@react-native-async-storage/async-storage';
import { CURRENT_SCHEMA_VERSION, GardenProfile } from '../types';
import { withAssumedPlantedDates } from '../engines/taskEngine';

const PROFILE_KEY = 'sprout:profile:v1';

export async function loadProfile(): Promise<GardenProfile | null> {
  try {
    const raw = await AsyncStorage.getItem(PROFILE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as GardenProfile;
    if (parsed.schemaVersion !== CURRENT_SCHEMA_VERSION) {
      // Only one version so far. When you add a v2, migrate here rather than
      // discarding — losing a saved garden is worse than a messy migration.
      return null;
    }
    // Gardens saved before every planted crop got a date: fill the
    // best guess once and keep it, so it ages from here.
    const filled = withEmailsOn(withFrostLatitude(withAssumedPlantedDates(parsed)));
    if (filled !== parsed) await saveProfile(filled).catch(() => {});
    return filled;
  } catch (e) {
    console.warn('GardenWise: could not read saved garden', e);
    return null;
  }
}

export async function saveProfile(profile: GardenProfile): Promise<void> {
  const toWrite: GardenProfile = { ...withFrostLatitude(withAssumedPlantedDates(profile)), savedAt: new Date().toISOString() };
  await AsyncStorage.setItem(PROFILE_KEY, JSON.stringify(toWrite));
}

/** Anyone who gave an email (and opted in) on a build from before the
 * Sunday email existed gets it switched on: giving an address means all
 * the emails until they unsubscribe (decided 2026-12-16). Someone who
 * turned it off in Settings has `false`, not undefined, and is left off. */
export function withEmailsOn(profile: GardenProfile): GardenProfile {
  if (!profile.email || !profile.emailOptIn || profile.emailRemindersEnabled !== undefined) return profile;
  return { ...profile, emailRemindersEnabled: true };
}

/** Frost estimates saved before they carried a latitude get it from the
 * garden's own location (it's where the estimate was made). */
export function withFrostLatitude(profile: GardenProfile): GardenProfile {
  if (!profile.frostDates || profile.frostDates.latitude != null || !profile.location) return profile;
  return { ...profile, frostDates: { ...profile.frostDates, latitude: profile.location.lat } };
}

export async function clearProfile(): Promise<void> {
  await AsyncStorage.removeItem(PROFILE_KEY);
}
