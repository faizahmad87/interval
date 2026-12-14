import type {
  ActivityDay,
  Bookmark,
  ConceptMastery,
  LessonProgress,
  ProgressSnapshot,
  QuizAttempt,
  RevisionSchedule,
} from "./schema";

/**
 * Persistence boundary. The UI only talks to this interface, so a cloud-synced
 * implementation (e.g. PostgreSQL behind an API) can replace IndexedDB later.
 */
export interface ProgressRepository {
  readonly kind: "indexeddb" | "memory";
  load(): Promise<ProgressSnapshot>;
  putLesson(p: LessonProgress): Promise<void>;
  putAttempt(a: QuizAttempt): Promise<void>;
  putMastery(m: ConceptMastery): Promise<void>;
  putRevision(r: RevisionSchedule): Promise<void>;
  deleteRevision(lessonId: string): Promise<void>;
  putBookmark(b: Bookmark): Promise<void>;
  deleteBookmark(lessonId: string): Promise<void>;
  putActivity(a: ActivityDay): Promise<void>;
  setLastLesson(lessonId: string): Promise<void>;
  /** Atomically replace all data (used by import). */
  replaceAll(s: ProgressSnapshot): Promise<void>;
}
