import type { ProgressRepository } from "./repository";
import { emptySnapshot, type ProgressSnapshot } from "./schema";

/**
 * Fallback when IndexedDB is unavailable (some private-browsing modes).
 * Data lives only for the session; the UI warns the user.
 */
export class MemoryRepository implements ProgressRepository {
  readonly kind = "memory" as const;
  private s: ProgressSnapshot = emptySnapshot();
  async load() { return structuredClone(this.s); }
  async putLesson(p: ProgressSnapshot["lessons"][string]) { this.s.lessons[p.lessonId] = p; }
  async putAttempt(a: ProgressSnapshot["attempts"][number]) { this.s.attempts = [...this.s.attempts.filter((x) => x.id !== a.id), a]; }
  async putMastery(m: ProgressSnapshot["mastery"][string]) { this.s.mastery[m.conceptId] = m; }
  async putRevision(r: ProgressSnapshot["revisions"][string]) { this.s.revisions[r.lessonId] = r; }
  async deleteRevision(id: string) { delete this.s.revisions[id]; }
  async putBookmark(b: ProgressSnapshot["bookmarks"][string]) { this.s.bookmarks[b.lessonId] = b; }
  async deleteBookmark(id: string) { delete this.s.bookmarks[id]; }
  async putActivity(a: ProgressSnapshot["activity"][string]) { this.s.activity[a.day] = a; }
  async setLastLesson(id: string) { this.s.lastLessonId = id; }
  async replaceAll(s: ProgressSnapshot) { this.s = structuredClone(s); }
}
