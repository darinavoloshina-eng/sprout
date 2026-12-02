// SplashScreen.tsx
// The in-app brand moment shown on every cold start, right after the native
// launch screen hands off to JS and before onboarding or Home appears. Not
// to be confused with the native launch screen (ios/Sprout/SplashScreen.
// storyboard) — that one is a single static frame the OS shows instantly,
// before any JS has even run, and can't animate. This one can, so the fade
// + rise lives here instead.
//
// Runs on a fixed minimum timer rather than tying its duration to font/
// profile loading (see App.tsx) — those two are usually near-instant on a
// warm start, and racing the animation against them would make the brand
// moment flicker by unpredictably fast on a fast device instead of reading
// as a deliberate beat. App.tsx waits for both this timer AND the real data
// to be ready before moving on, so a slow load just holds here a little
// longer rather than cutting away mid-animation.
//
// OwlMark (components/OwlMark.tsx) is a vector redraw of the real app icon (see
// ios/Sprout/Images.xcassets/AppIcon.appiconset) — same shapes, same
// colors, same cream background — so the icon a user just tapped and this
// screen read as the same mark, not two different ones. It's built with
// react-native-svg rather than a bundled image asset so it stays crisp at
// any device scale with nothing extra to ship.

import React, { useEffect, useRef } from 'react';
import { Animated, Easing, StatusBar, StyleSheet, View } from 'react-native';
import { colors, space } from '../theme';
import { OwlMark } from '../components/OwlMark';
import { Wordmark } from '../components/Wordmark';

// The mark is fully in by ~0.6s; this leaves a beat to see it.
const MIN_DISPLAY_MS = 1750;

export interface SplashScreenProps {
  onFinish: () => void;
}

export default function SplashScreen({ onFinish }: SplashScreenProps) {
  const markOpacity = useRef(new Animated.Value(0)).current;
  const markRise = useRef(new Animated.Value(14)).current;

  useEffect(() => {
    Animated.sequence([
      Animated.parallel([
        Animated.timing(markOpacity, {
          toValue: 1,
          duration: 620,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
        Animated.timing(markRise, {
          toValue: 0,
          duration: 620,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
      ]),
    ]).start();

    const timer = setTimeout(onFinish, MIN_DISPLAY_MS);
    return () => clearTimeout(timer);
    // onFinish is passed a fresh inline callback from App.tsx on every
    // render; keying this off it would restart the timer, so it's
    // deliberately excluded — this effect is meant to run exactly once,
    // on mount. The wordmark is drawn as outlines
    // (components/Wordmark.tsx), so nothing here waits for the fonts.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <View style={styles.screen}>
      <Animated.View
        style={{
          opacity: markOpacity,
          transform: [{ translateY: markRise }],
          alignItems: 'center',
        }}
      >
        <View style={styles.owlCircle}>
          <OwlMark size={52} />
        </View>
        <View style={styles.wordmark}>
          <Wordmark size={28} color={colors.onPine} />
        </View>
      </Animated.View>
    </View>
  );
}

/** The splash, drawn on top of the first real screen and dissolving away.
 * Swapping straight from the green splash to Home read as a flash
 * (TestFlight 2026-11-21), so App.tsx shows the next screen underneath
 * this and lets it fade through. The mark drifts up and fades a little
 * ahead of the green so it doesn't linger as a ghost. */
export function SplashFadeOut({ onGone }: { onGone: () => void }) {
  const fade = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    Animated.timing(fade, {
      toValue: 0,
      duration: 520,
      easing: Easing.inOut(Easing.quad),
      useNativeDriver: true,
    }).start(() => onGone());
    // Runs once on mount; see the note in SplashScreen above.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const markOpacity = fade.interpolate({ inputRange: [0.4, 1], outputRange: [0, 1], extrapolate: 'clamp' });
  const markLift = fade.interpolate({ inputRange: [0, 1], outputRange: [-8, 0] });
  return (
    <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.screen, { opacity: fade }]}>
      <StatusBar barStyle="light-content" />
      <Animated.View style={{ opacity: markOpacity, transform: [{ translateY: markLift }], alignItems: 'center' }}>
        <View style={styles.owlCircle}>
          <OwlMark size={52} />
        </View>
        <View style={styles.wordmark}>
          <Wordmark size={28} color={colors.onPine} />
        </View>
      </Animated.View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  // Smaller mark and wordmark read quieter and more upscale
  // (TestFlight 2026-11-20).
  owlCircle: {
    width: 84,
    height: 84,
    borderRadius: 42,
    backgroundColor: colors.onPine,
    alignItems: 'center',
    justifyContent: 'center',
  },
  // Green like the welcome card (D1) that follows it, and the native launch
  // screen (ios/Sprout/SplashScreen.storyboard) is the same green.
  screen: {
    flex: 1,
    backgroundColor: colors.pine,
    alignItems: 'center',
    justifyContent: 'center',
  },
  wordmark: {
    marginTop: space.md,
  },
});
