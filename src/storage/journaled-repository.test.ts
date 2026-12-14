import { describe, expect, it } from "vitest";
import { JOURNAL_KEY, JournaledRepository } from "./journaled-repository";
import { MemoryRepository } from "./memory-repository";

class FakeStorage {
  m = new Map<string, string>();
  getItem(k: string) { return this.m.get(k) ?? null; }
  setItem(k: string, v: string) { this.m.set(k, v); }
  removeItem(k: string) { this.m.delete(k); }
}

const lesson = { lessonId: "a", status: "completed" as const, startedAt: 1, lastOpenedAt: 1, readingSeconds: 0 };

describe("journaled repository", () => {
  it("clears the journal once a write lands", async () => {
    const store = new FakeStorage();
    const repo = new JournaledRepository(new MemoryRepository(), store);
    await repo.putLesson(lesson);
    expect(store.getItem(JOURNAL_KEY)).toBeNull();
    expect((await repo.load()).lessons.a.status).toBe("completed");
  });

  it("replays writes that never reached the database (e.g. tab closed mid-write)", async () => {
    const store = new FakeStorage();
    store.setItem(JOURNAL_KEY, JSON.stringify([{ id: "x", method: "putLesson", arg: lesson }, { id: "y", method: "setLastLesson", arg: "a" }]));
    const repo = new JournaledRepository(new MemoryRepository(), store);
    const snap = await repo.load();
    expect(snap.lessons.a.status).toBe("completed");
    expect(snap.lastLessonId).toBe("a");
    expect(store.getItem(JOURNAL_KEY)).toBeNull();
  });

  it("replays an interrupted reset", async () => {
    const store = new FakeStorage();
    const inner = new MemoryRepository();
    await inner.putLesson(lesson);
    store.setItem(JOURNAL_KEY, JSON.stringify([{ id: "r", method: "replaceAll", arg: { lessons: {}, attempts: [], mastery: {}, revisions: {}, bookmarks: {}, activity: {} } }]));
    const snap = await new JournaledRepository(inner, store).load();
    expect(snap.lessons).toEqual({});
  });
});
