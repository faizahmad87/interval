import type { ConceptMastery } from "@/lib/mastery";
import type { RevisionSchedule } from "@/lib/srs";
import type { ActivityDay } from "@/lib/stats";

export type { ConceptMastery, RevisionSchedule, ActivityDay };

export type LessonStatus = "started" | "completed";

export interface ReadingPosition {
  sectionId: string;
  /** Pixels scrolled past the top of that section. */
  offset: number;
}

export interface LessonProgress {
  lessonId: string;
  status: LessonStatus;
  startedAt: number;
  lastOpenedAt: number;
  completedAt?: number;
  readingSeconds: number;
  position?: ReadingPosition;
}

/** 1 = correct, 0.5 = partially (self-assessed short answer), 0 = incorrect. */
export type AnswerValue = 0 | 0.5 | 1;

export interface AnswerRecord {
  questionId: string;
  lessonId: string;
  conceptId: string;
  value: AnswerValue;
  /** Selected option index, true/false, or the learner's written answer. */
  response?: number | boolean | string;
}

export type AttemptKind = "lesson" | "quick" | "review";

export interface QuizAttempt {
  id: string;
  kind: AttemptKind;
  lessonId?: string;
  startedAt: number;
  finishedAt: number;
  answers: AnswerRecord[];
  score: number;
  total: number;
}

export interface Bookmark {
  lessonId: string;
  createdAt: number;
}

export type ThemePref = "system" | "light" | "dark";

export interface UserPreferences {
  theme: ThemePref;
  readingFont: "sans" | "serif";
  textSize: "s" | "m" | "l";
}

export const DEFAULT_PREFS: UserPreferences = { theme: "system", readingFont: "sans", textSize: "m" };

/** Everything the learner has produced. Small enough to hold in memory. */
export interface ProgressSnapshot {
  lessons: Record<string, LessonProgress>;
  attempts: QuizAttempt[];
  mastery: Record<string, ConceptMastery>;
  revisions: Record<string, RevisionSchedule>;
  bookmarks: Record<string, Bookmark>;
  activity: Record<string, ActivityDay>;
  lastLessonId?: string;
}

export const emptySnapshot = (): ProgressSnapshot => ({
  lessons: {},
  attempts: [],
  mastery: {},
  revisions: {},
  bookmarks: {},
  activity: {},
});
