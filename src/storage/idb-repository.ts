import { openDB, type DBSchema, type IDBPDatabase } from "idb";
import type { ProgressRepository } from "./repository";
import {
  emptySnapshot,
  type ActivityDay,
  type Bookmark,
  type ConceptMastery,
  type LessonProgress,
  type ProgressSnapshot,
  type QuizAttempt,
  type RevisionSchedule,
} from "./schema";

interface IntervalDB extends DBSchema {
  lessons: { key: string; value: LessonProgress };
  attempts: { key: string; value: QuizAttempt; indexes: { byFinished: number } };
  mastery: { key: string; value: ConceptMastery };
  revisions: { key: string; value: RevisionSchedule };
  bookmarks: { key: string; value: Bookmark };
  activity: { key: string; value: ActivityDay };
  meta: { key: string; value: unknown };
}

const DB_NAME = "interval";
const DB_VERSION = 1;
const STORES = ["lessons", "attempts", "mastery", "revisions", "bookmarks", "activity", "meta"] as const;

export class IndexedDbRepository implements ProgressRepository {
  readonly kind = "indexeddb" as const;
  private constructor(private db: IDBPDatabase<IntervalDB>) {}

  static async open(): Promise<IndexedDbRepository> {
    const db = await openDB<IntervalDB>(DB_NAME, DB_VERSION, {
      upgrade(db) {
        db.createObjectStore("lessons", { keyPath: "lessonId" });
        const attempts = db.createObjectStore("attempts", { keyPath: "id" });
        attempts.createIndex("byFinished", "finishedAt");
        db.createObjectStore("mastery", { keyPath: "conceptId" });
        db.createObjectStore("revisions", { keyPath: "lessonId" });
        db.createObjectStore("bookmarks", { keyPath: "lessonId" });
        db.createObjectStore("activity", { keyPath: "day" });
        db.createObjectStore("meta");
      },
    });
    return new IndexedDbRepository(db);
  }

  async load(): Promise<ProgressSnapshot> {
    const tx = this.db.transaction(STORES, "readonly");
    const [lessons, attempts, mastery, revisions, bookmarks, activity, last] = await Promise.all([
      tx.objectStore("lessons").getAll(),
      tx.objectStore("attempts").index("byFinished").getAll(),
      tx.objectStore("mastery").getAll(),
      tx.objectStore("revisions").getAll(),
      tx.objectStore("bookmarks").getAll(),
      tx.objectStore("activity").getAll(),
      tx.objectStore("meta").get("lastLessonId"),
    ]);
    await tx.done;
    const s = emptySnapshot();
    for (const l of lessons) s.lessons[l.lessonId] = l;
    s.attempts = attempts;
    for (const m of mastery) s.mastery[m.conceptId] = m;
    for (const r of revisions) s.revisions[r.lessonId] = r;
    for (const b of bookmarks) s.bookmarks[b.lessonId] = b;
    for (const a of activity) s.activity[a.day] = a;
    if (typeof last === "string") s.lastLessonId = last;
    return s;
  }

  async putLesson(p: LessonProgress) { await this.db.put("lessons", p); }
  async putAttempt(a: QuizAttempt) { await this.db.put("attempts", a); }
  async putMastery(m: ConceptMastery) { await this.db.put("mastery", m); }
  async putRevision(r: RevisionSchedule) { await this.db.put("revisions", r); }
  async deleteRevision(id: string) { await this.db.delete("revisions", id); }
  async putBookmark(b: Bookmark) { await this.db.put("bookmarks", b); }
  async deleteBookmark(id: string) { await this.db.delete("bookmarks", id); }
  async putActivity(a: ActivityDay) { await this.db.put("activity", a); }
  async setLastLesson(id: string) { await this.db.put("meta", id, "lastLessonId"); }

  async replaceAll(s: ProgressSnapshot) {
    const tx = this.db.transaction(STORES, "readwrite");
    await Promise.all(STORES.map((name) => tx.objectStore(name).clear()));
    const ops: Promise<unknown>[] = [];
    for (const v of Object.values(s.lessons)) ops.push(tx.objectStore("lessons").put(v));
    for (const v of s.attempts) ops.push(tx.objectStore("attempts").put(v));
    for (const v of Object.values(s.mastery)) ops.push(tx.objectStore("mastery").put(v));
    for (const v of Object.values(s.revisions)) ops.push(tx.objectStore("revisions").put(v));
    for (const v of Object.values(s.bookmarks)) ops.push(tx.objectStore("bookmarks").put(v));
    for (const v of Object.values(s.activity)) ops.push(tx.objectStore("activity").put(v));
    if (s.lastLessonId) ops.push(tx.objectStore("meta").put(s.lastLessonId, "lastLessonId"));
    await Promise.all(ops);
    await tx.done;
  }
}
