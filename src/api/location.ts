// location.ts
// expo-location's getCurrentPositionAsync has no built-in timeout, and with
// Accuracy.High it can hang indefinitely indoors, on a weak signal, or in a
// Simulator with no location set, leaving a "Locating..." card stuck with
// no way out. Shared by onboarding and Edit location so both always fall
// back to typing a city instead of hanging — this used to live only in
// EditLocationScreen, and onboarding hung where it didn't.

import * as Location from 'expo-location';

const GPS_TIMEOUT_MS = 12000;
const FALLBACK_TIMEOUT_MS = 8000;

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  return Promise.race([
    p,
    new Promise<never>((_, reject) => setTimeout(() => reject(new Error('Location request timed out')), ms)),
  ]);
}

/** Where the phone is, trying the quick and accurate options in turn so it
 * rarely fails (TestFlight 2026-11-20: a GPS-only fix with a 10s cap
 * often timed out indoors):
 * 1. a fix the phone took in the last 10 minutes, if it's within 1 km;
 * 2. a real GPS fix (High, not Balanced: a WiFi/cell estimate tends to snap
 *    to the nearest big city for a rural address);
 * 3. a WiFi/cell fix, which is quick indoors and still the right town;
 * 4. whatever the phone last knew.
 * Rejects only when all of them come up empty. */
export async function getCurrentPositionWithTimeout(): Promise<Location.LocationObject> {
  try {
    const recent = await Location.getLastKnownPositionAsync({ maxAge: 10 * 60 * 1000, requiredAccuracy: 1000 });
    if (recent) return recent;
  } catch {
    // fall through to a fresh fix
  }
  try {
    return await withTimeout(Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High }), GPS_TIMEOUT_MS);
  } catch {
    // fall through
  }
  try {
    return await withTimeout(
      Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }),
      FALLBACK_TIMEOUT_MS
    );
  } catch {
    // fall through
  }
  const last = await Location.getLastKnownPositionAsync().catch(() => null);
  if (last) return last;
  throw new Error('Location unavailable');
}
