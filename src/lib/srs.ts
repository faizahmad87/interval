import { addDays } from "./dates";

/**
 * Simple interval-based spaced repetition.
 *
 * `stage` counts successful reviews. Completing a lesson schedules the first
 * revision one day later; each "good" review advances to the next interval.
 */
export const INTERVALS = [1, 3, 7, 14, 30] as const;
export const MAX_STAGE = INTERVALS.length;

export type ReviewOutcome = "good" | "hard" | "again";

export interface RevisionEvent {
  at: number;
  outcome: ReviewOutcome;
  intervalDays: number;
}

export interface RevisionSchedule {
  lessonId: string;
  stage: number;
  intervalDays: number;
  dueAt: number; // local midnight of the due day
  createdAt: number;
  lastReviewedAt?: number;
  history: RevisionEvent[];
}

export function intervalForStage(stage: number): number {
  return INTERVALS[Math.min(Math.max(stage, 0), INTERVALS.length - 1)];
}

export function firstSchedule(lessonId: string, now: number): RevisionSchedule {
  const intervalDays = INTERVALS[0];
  return { lessonId, stage: 0, intervalDays, dueAt: addDays(now, intervalDays), createdAt: now, history: [] };
}

/** The interval (days) a given outcome would produce — used to label buttons. */
export function previewInterval(s: Pick<RevisionSchedule, "stage">, outcome: ReviewOutcome): number {
  return next(s.stage, outcome).intervalDays;
}

function next(stage: number, outcome: ReviewOutcome): { stage: number; intervalDays: number } {
  switch (outcome) {
    case "good": {
      const s = Math.min(stage + 1, MAX_STAGE);
      return { stage: s, intervalDays: intervalForStage(s) };
    }
    case "hard":
      // Stay at the current stage, review again in half the usual gap.
      return { stage, intervalDays: Math.max(1, Math.ceil(intervalForStage(stage) / 2)) };
    case "again":
      // Forgotten: step back two stages and see it tomorrow.
      return { stage: Math.max(0, stage - 2), intervalDays: 1 };
  }
}

export function applyReview(s: RevisionSchedule, outcome: ReviewOutcome, now: number): RevisionSchedule {
  const n = next(s.stage, outcome);
  return {
    ...s,
    stage: n.stage,
    intervalDays: n.intervalDays,
    dueAt: addDays(now, n.intervalDays),
    lastReviewedAt: now,
    history: [...s.history, { at: now, outcome, intervalDays: n.intervalDays }],
  };
}

export function isDue(s: RevisionSchedule, now: number): boolean {
  return s.dueAt <= now;
}

/** Suggest an outcome from quiz results; the learner can override it. */
export function suggestOutcome(score: number, total: number): ReviewOutcome {
  if (total === 0) return "good";
  const ratio = score / total;
  if (ratio >= 0.999) return "good";
  if (ratio >= 0.5) return "hard";
  return "again";
}
