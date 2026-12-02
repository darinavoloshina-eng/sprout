// useLiveWeather.ts
// This is the fix for the bug where the schedule was computed once during
// onboarding and then never changed. Weather is refetched when the app opens
// and whenever it returns to the foreground with a stale snapshot, and the
// updated snapshot is written back to the profile so the schedule recomputes.

import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, AppStateStatus } from 'react-native';
import { fetchWeather } from '../api/weather';
import { saveProfile } from '../api/storage';
import { GardenProfile } from '../types';

const STALE_AFTER_MS = 3 * 60 * 60 * 1000; // 3 hours
// A failed refresh is retried after these delays before giving up. The
// usual failure is a request fired the instant the app comes back to the
// foreground, before iOS has the connection back up, even on strong Wi-Fi
// (TestFlight note 2026-12-01: "No connection right now" while online).
const RETRY_DELAYS_MS = [2000, 6000];
// A saved forecast younger than this is still good enough to plan from, so
// a failed refresh says nothing rather than putting up a warning.
const WARN_AFTER_MS = 12 * 60 * 60 * 1000;

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** The weather, retried a couple of times before giving up. */
async function fetchWithRetry(lat: number, lon: number) {
  for (let attempt = 0; ; attempt++) {
    try {
      return await fetchWeather(lat, lon);
    } catch (e) {
      if (attempt >= RETRY_DELAYS_MS.length) throw e;
      await wait(RETRY_DELAYS_MS[attempt]);
    }
  }
}

function savedForecastIsOld(profile: GardenProfile): boolean {
  if (!profile.weather || !profile.weatherFetchedAt) return true;
  const age = Date.now() - new Date(profile.weatherFetchedAt).getTime();
  return Number.isNaN(age) || age > WARN_AFTER_MS;
}

export function isWeatherStale(profile: GardenProfile): boolean {
  if (!profile.weather || !profile.weatherFetchedAt) return true;
  const age = Date.now() - new Date(profile.weatherFetchedAt).getTime();
  return Number.isNaN(age) || age > STALE_AFTER_MS;
}

export function useLiveWeather(
  profile: GardenProfile,
  onProfileChange: (p: GardenProfile) => void
) {
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Held in a ref so the AppState listener always sees the current profile
  // without being torn down and re-added on every profile change.
  const profileRef = useRef(profile);
  profileRef.current = profile;

  const inFlight = useRef(false);

  const refresh = useCallback(
    async (force = false) => {
      const current = profileRef.current;
      if (!current.location) return;
      if (!force && !isWeatherStale(current)) return;
      if (inFlight.current) return;

      inFlight.current = true;
      setRefreshing(true);
      try {
        const weather = await fetchWithRetry(current.location.lat, current.location.lon);
        const updated: GardenProfile = {
          ...profileRef.current,
          weather,
          weatherFetchedAt: new Date().toISOString(),
        };
        onProfileChange(updated);
        await saveProfile(updated);
        setError(null);
      } catch {
        // Keep showing the last known schedule rather than blanking the
        // screen, and only mention it once that forecast is getting old.
        // Being offline has its own banner on Home (useNetworkStatus), so
        // this doesn't guess at the cause.
        setError(
          savedForecastIsOld(profileRef.current)
            ? "Couldn't update the forecast just now, so this is the last one we saved. Pull down to try again."
            : null
        );
      } finally {
        inFlight.current = false;
        setRefreshing(false);
      }
    },
    [onProfileChange]
  );

  useEffect(() => {
    refresh();
  }, [refresh]);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (next: AppStateStatus) => {
      if (next === 'active') refresh();
    });
    return () => sub.remove();
  }, [refresh]);

  return { refreshing, error, refresh };
}
