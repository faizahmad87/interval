import { addDays, dayKey } from "./dates";

export interface ActivityDay {
  day: string; // YYYY-MM-DD
  seconds: number;
  answers: number;
}

/** A day counts towards the streak if any real learning happened. */
export function isActive(a: ActivityDay | undefined): boolean {
  return !!a && (a.seconds >= 30 || a.answers > 0);
}

/**
 * Consecutive active days ending today. If today has no activity yet, the
 * streak is still "alive" and counts back from yesterday.
 */
export function currentStreak(activity: Record<string, ActivityDay>, now: number): number {
  let cursor = now;
  if (!isActive(activity[dayKey(cursor)])) cursor = addDays(now, -1);
  let streak = 0;
  while (isActive(activity[dayKey(cursor)])) {
    streak++;
    cursor = addDays(cursor, -1);
  }
  return streak;
}

export function totalSeconds(activity: Record<string, ActivityDay>): number {
  return Object.values(activity).reduce((s, a) => s + a.seconds, 0);
}

/** The last `n` days (oldest first), filling gaps with zeros. */
export function lastNDays(activity: Record<string, ActivityDay>, n: number, now: number): ActivityDay[] {
  const out: ActivityDay[] = [];
  for (let i = n - 1; i >= 0; i--) {
    const key = dayKey(addDays(now, -i));
    out.push(activity[key] ?? { day: key, seconds: 0, answers: 0 });
  }
  return out;
}
