import { describe, expect, it } from "vitest";
import { createBackup, parseBackup, summarizeBackup } from "./backup";
import { DEFAULT_PREFS, emptySnapshot } from "./schema";

describe("backup", () => {
  it("round-trips", () => {
    const s = emptySnapshot();
    s.lessons.a = { lessonId: "a", status: "completed", startedAt: 1, lastOpenedAt: 2, completedAt: 3, readingSeconds: 60 };
    s.lastLessonId = "a";
    const b = parseBackup(JSON.stringify(createBackup(s, { ...DEFAULT_PREFS, theme: "dark" })));
    expect(b.data.lessons.a.status).toBe("completed");
    expect(b.data.lastLessonId).toBe("a");
    expect(b.preferences.theme).toBe("dark");
    expect(summarizeBackup(b).completed).toBe(1);
  });
  it("rejects junk with a readable message", () => {
    expect(() => parseBackup("not json")).toThrow(/valid JSON/);
    expect(() => parseBackup('{"hello":1}')).toThrow(/Interval backup/);
    expect(() => parseBackup('{"format":"interval-backup","version":99,"data":{}}')).toThrow(/newer/);
    expect(() => parseBackup('{"format":"interval-backup","version":1,"data":{"attempts":5}}')).toThrow(/attempts/);
  });
});
