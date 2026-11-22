// reviewPrompt.ts
// When to ask for an App Store rating. Only at a happy moment (a harvest
// just logged, or a task streak just reaching a milestone), and at most once
// every few months. Apple also caps the prompt at three times a year and
// decides itself whether to show it, so asking never nags.

import { GardenProfile } from './types';
import { computeStreak } from './engines/taskEngine';

export const REVIEW_COOLDOWN_DAYS = 120;
const STREAK_MILESTONES = [3, 7, 14];

/** Which happy moment this change is, if any. A harvest waits for the
 * Nice pick screen's Done (App.tsx), so the prompt never covers the
 * celebration; a streak milestone asks right away. */
export function reviewMomentKind(
  prev: GardenProfile | null,
  next: GardenProfile | null,
  today: Date = new Date()
): 'harvest' | 'streak' | null {
  if (!prev || !next) return null;
  if (next.reviewAskedAt) {
    const daysSince = (today.getTime() - new Date(next.reviewAskedAt).getTime()) / 86400000;
    if (daysSince < REVIEW_COOLDOWN_DAYS) return null;
  }
  if ((next.harvests?.length ?? 0) > (prev.harvests?.length ?? 0)) return 'harvest';
  const before = computeStreak(prev, today);
  const after = computeStreak(next, today);
  return after > before && STREAK_MILESTONES.includes(after) ? 'streak' : null;
}

export function isReviewMoment(
  prev: GardenProfile | null,
  next: GardenProfile | null,
  today: Date = new Date()
): boolean {
  return reviewMomentKind(prev, next, today) !== null;
}
