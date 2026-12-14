import { describe, expect, it } from "vitest";
import { addDays, dayKey, daysBetween, formatDuration } from "./dates";
import { applyReview, firstSchedule, isDue, previewInterval, suggestOutcome } from "./srs";
import { masteryLevel, recordAnswer } from "./mastery";
import { currentStreak, lastNDays, totalSeconds, type ActivityDay } from "./stats";
import { search, type SearchDoc } from "./search";

const T0 = new Date(2026, 0, 10, 14, 30).getTime(); // Jan 10, 14:30 local

describe("dates", () => {
  it("addDays lands on local midnight", () => {
    const d = new Date(addDays(T0, 3));
    expect([d.getDate(), d.getHours(), d.getMinutes()]).toEqual([13, 0, 0]);
  });
  it("daysBetween counts calendar days", () => {
    expect(daysBetween(T0, addDays(T0, 7) + 5 * 3600_000)).toBe(7);
  });
  it("formats durations", () => {
    expect(formatDuration(0)).toBe("0m");
    expect(formatDuration(30)).toBe("<1m");
    expect(formatDuration(600)).toBe("10m");
    expect(formatDuration(3900)).toBe("1h 5m");
  });
});

describe("spaced repetition", () => {
  it("first revision is due the next day", () => {
    const s = firstSchedule("l", T0);
    expect(daysBetween(T0, s.dueAt)).toBe(1);
    expect(isDue(s, T0)).toBe(false);
    expect(isDue(s, addDays(T0, 1))).toBe(true);
  });
  it("good reviews walk 1 → 3 → 7 → 14 → 30 and cap at 30", () => {
    let s = firstSchedule("l", T0);
    const seen: number[] = [s.intervalDays];
    for (let i = 0; i < 6; i++) {
      s = applyReview(s, "good", s.dueAt);
      seen.push(s.intervalDays);
    }
    expect(seen).toEqual([1, 3, 7, 14, 30, 30, 30]);
    expect(s.history).toHaveLength(6);
  });
  it("hard keeps the stage and halves the gap", () => {
    let s = firstSchedule("l", T0);
    s = applyReview(s, "good", T0); // stage 1, 3d
    s = applyReview(s, "good", T0); // stage 2, 7d
    const h = applyReview(s, "hard", T0);
    expect(h.stage).toBe(2);
    expect(h.intervalDays).toBe(4);
    expect(previewInterval(s, "good")).toBe(14);
  });
  it("again steps back and returns tomorrow", () => {
    let s = firstSchedule("l", T0);
    for (let i = 0; i < 4; i++) s = applyReview(s, "good", T0);
    const a = applyReview(s, "again", T0);
    expect(a.stage).toBe(2);
    expect(a.intervalDays).toBe(1);
    expect(daysBetween(T0, a.dueAt)).toBe(1);
  });
  it("suggests outcomes from scores", () => {
    expect(suggestOutcome(3, 3)).toBe("good");
    expect(suggestOutcome(2, 3)).toBe("hard");
    expect(suggestOutcome(0, 3)).toBe("again");
  });
});

describe("mastery", () => {
  it("is derived from real answers", () => {
    expect(masteryLevel(undefined)).toBe("new");
    let m = recordAnswer(undefined, "c", "l", 1, T0);
    expect(masteryLevel(m)).toBe("learning");
    m = recordAnswer(m, "c", "l", 1, T0);
    m = recordAnswer(m, "c", "l", 1, T0);
    expect(masteryLevel(m)).toBe("solid");
    m = recordAnswer(m, "c", "l", 0, T0);
    m = recordAnswer(m, "c", "l", 0, T0);
    m = recordAnswer(m, "c", "l", 0, T0);
    expect(masteryLevel(m)).toBe("shaky");
  });
  it("keeps only the recent window", () => {
    let m = recordAnswer(undefined, "c", "l", 0, T0);
    for (let i = 0; i < 10; i++) m = recordAnswer(m, "c", "l", 1, T0);
    expect(m.recent).toHaveLength(6);
    expect(m.attempts).toBe(11);
  });
});

describe("stats", () => {
  const act = (offset: number, seconds = 120): ActivityDay => ({ day: dayKey(addDays(T0, offset)), seconds, answers: 0 });
  const toMap = (xs: ActivityDay[]) => Object.fromEntries(xs.map((a) => [a.day, a]));
  it("counts consecutive days including today", () => {
    expect(currentStreak(toMap([act(0), act(-1), act(-2), act(-4)]), T0)).toBe(3);
  });
  it("keeps the streak alive if today is not done yet", () => {
    expect(currentStreak(toMap([act(-1), act(-2)]), T0)).toBe(2);
  });
  it("ignores trivially short days", () => {
    expect(currentStreak(toMap([act(0, 5)]), T0)).toBe(0);
  });
  it("totals and windows", () => {
    const m = toMap([act(0), act(-3)]);
    expect(totalSeconds(m)).toBe(240);
    const w = lastNDays(m, 7, T0);
    expect(w).toHaveLength(7);
    expect(w.map((d) => d.seconds)).toEqual([0, 0, 0, 120, 0, 0, 120]);
  });
});

describe("search", () => {
  const doc = (over: Partial<SearchDoc>): SearchDoc => ({
    lessonId: "x", title: "", summary: "", trackTitle: "", moduleTitle: "", concepts: [], tags: [], headings: [], body: "", ...over,
  });
  const docs = [
    doc({ lessonId: "idx", title: "Database indexing", tags: ["b-tree"], body: "an index is a sorted structure" }),
    doc({ lessonId: "tcp", title: "TCP handshake", concepts: ["SYN and ACK"], body: "the client sends syn" }),
    doc({ lessonId: "mvcc", title: "MVCC", body: "postgres keeps row versions; an index points to tuples" }),
  ];
  it("ranks title matches first", () => {
    expect(search(docs, "index").map((h) => h.doc.lessonId)).toEqual(["idx", "mvcc"]);
  });
  it("requires all terms", () => {
    expect(search(docs, "syn tcp").map((h) => h.doc.lessonId)).toEqual(["tcp"]);
    expect(search(docs, "tcp postgres")).toEqual([]);
  });
  it("matches tags and is case-insensitive", () => {
    expect(search(docs, "B-Tree")[0].doc.lessonId).toBe("idx");
  });
});
